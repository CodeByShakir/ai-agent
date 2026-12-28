import json
from collections.abc import Callable
from typing import Any

# Our budget for one request. The model could take far more, but every token is
# sent again in every round, so a long context is slow, costly and distracting.
MAX_TOKENS = 20_000

KEEP_RESULTS = 3  # the newest tool results always stay
KEEP_MESSAGES = 6  # the newest messages always stay

CLEARED = "(Cleared to save space. Use the tool again if you still need this.)"


# A rough count: a token is about 4 characters of English.
def estimate_tokens(data: list[dict[str, Any]]) -> int:
    return len(json.dumps(data, ensure_ascii=False)) // 4


# Long tasks: old tool results are the biggest and least useful part. We empty
# them, but keep the steps, so the model still sees what it did.
def clear_old_results(steps: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if estimate_tokens(steps) <= MAX_TOKENS:
        return steps
    results = [i for i, step in enumerate(steps) if step["type"] == "function_result"]
    old = set(results[:-KEEP_RESULTS])
    return [
        {**step, "result": CLEARED} if i in old else step for i, step in enumerate(steps)
    ]


# Long conversations: we replace the oldest messages with a summary.
# summarise is a function that calls the model. The tests pass a fake one.
def shorten_history(
    history: list[dict[str, Any]],
    summarise: Callable[[list[dict[str, Any]]], str],
) -> list[dict[str, Any]]:
    if estimate_tokens(history) <= MAX_TOKENS or len(history) <= KEEP_MESSAGES:
        return history
    old, recent = history[:-KEEP_MESSAGES], history[-KEEP_MESSAGES:]
    summary = f"Summary of our conversation so far:\n{summarise(old)}"
    return [{"role": "user", "text": summary}, *recent]
