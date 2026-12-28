import json
import os
from collections import defaultdict
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from lmnr import evaluate

DATA_FOLDER = Path(__file__).parent / "data"


def load_dataset(name: str) -> list[dict[Any, Any]]:
    return json.loads((DATA_FOLDER / f"{name}.json").read_text(encoding="utf-8"))


# Cases run 2 at a time: each one waits on the model, so one after another
# would be slow, but Gemini's free tier allows only 15 requests a minute.
CONCURRENCY = 2


# With a Laminar key, the results go to the Laminar dashboard, where you can
# compare one run with the last. Without one, we run the same cases here and
# print the scores.
def run_evals(
    group_name: str,
    data: list[dict[Any, Any]],
    executor: Callable[..., Any],
    evaluators: dict[str, Callable[[Any, Any], Any]],
) -> None:
    if os.environ.get("LMNR_PROJECT_API_KEY"):
        datapoints: list[Any] = list(data)
        evaluate(
            data=datapoints,
            executor=executor,
            evaluators=evaluators,
            group_name=group_name,
            concurrency_limit=CONCURRENCY,
        )
        return

    # Their logs may mix, because cases run at the same time.
    # A case that fails (the model is overloaded, say) is reported, not hidden,
    # and the other cases still run.
    def run_case(case: dict[str, Any]) -> tuple[dict[str, Any], dict[str, float]]:
        try:
            output = executor(case["data"])
            case_scores: dict[str, float] = {}
            for evaluator in evaluators.values():
                case_scores.update(evaluator(output, case["target"]))
            return output, case_scores
        except Exception as error:
            return {"tool_names": [], "error": str(error)}, {}

    with ThreadPoolExecutor(max_workers=CONCURRENCY) as pool:
        results = list(pool.map(run_case, data))

    print(f"\n{group_name} (no LMNR_PROJECT_API_KEY, so the results stay here)\n")
    scores: dict[str, list[float]] = defaultdict(list)
    for case, (output, case_scores) in zip(data, results):
        if "error" in output:
            print(f"  ERROR  {case['data']['prompt']!r}: {output['error'][:200]}")
        for name, score in case_scores.items():
            scores[name].append(score)
            mark = "pass" if score == 1 else "FAIL"
            picked = ", ".join(output["tool_names"]) or "no tool"
            print(
                f"  {mark}  {name} {score:.2f}  {case['data']['prompt']!r} -> {picked}"
            )

    print()
    for name, values in scores.items():
        print(
            f"  {name}: {sum(values) / len(values):.2f} average over {len(values)} cases"
        )
