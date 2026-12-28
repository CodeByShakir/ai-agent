import json
from typing import Any

from google import genai
from google.genai import interactions
from pydantic import BaseModel, Field

# Scorers: each takes what the agent did (output) and what we wanted (target)
# and returns a score from 0 to 1.


# Golden cases: did the model pick every tool we expected? 1 or 0.
def tools_selected(output: dict[str, Any], target: dict[str, Any]) -> float:
    expected = set(target.get("expected_tools", []))
    return 1.0 if expected <= set(output["tool_names"]) else 0.0


# Negative cases: did the model stay away from the forbidden tools? 1 or 0.
def tools_avoided(output: dict[str, Any], target: dict[str, Any]) -> float:
    forbidden = set(target.get("forbidden_tools", []))
    return 0.0 if forbidden & set(output["tool_names"]) else 1.0


# Secondary cases: partial credit, as an F1 score.
#   precision: of the tools it picked, how many did we expect?
#   recall:    of the tools we expected, how many did it pick?
def tool_selection_score(output: dict[str, Any], target: dict[str, Any]) -> float:
    expected = set(target.get("expected_tools", []))
    selected = set(output["tool_names"])
    if not expected and not selected:
        return 1.0
    correct = len(expected & selected)
    if correct == 0:
        return 0.0
    precision = correct / len(selected)
    recall = correct / len(expected)
    return 2 * precision * recall / (precision + recall)


# Each category is scored by its own scorer, under its own name. A case only
# gets the score that fits it, so a golden case can't raise the negative average.
def score_by_category(
    output: dict[str, Any], target: dict[str, Any]
) -> dict[str, float]:
    match target["category"]:
        case "golden":
            return {"tools_selected": tools_selected(output, target)}
        case "negative":
            return {"tools_avoided": tools_avoided(output, target)}
        case "secondary":
            return {"selection_score": tool_selection_score(output, target)}
    raise ValueError(f"Unknown category: {target['category']}")


# Whole tasks: of the tools we expected, in this order, how far did it get?
# They must come in order, but other calls may come in between. 1 is all of them.
def tool_order_correct(output: dict[str, Any], target: dict[str, Any]) -> float:
    expected = target.get("expected_tool_order", [])
    if not expected:
        return 1.0
    matched = 0
    for name in output["tool_names"]:
        if matched < len(expected) and name == expected[matched]:
            matched += 1
    return matched / len(expected)


# LLM-as-judge: a second, stronger model marks the agent's answer. Its answer
# must fit this schema, so we can read the score with code.
class Verdict(BaseModel):
    score: int = Field(
        ge=1, le=10, description="Score from 1 to 10, where 10 is perfect"
    )
    reason: str = Field(description="A short explanation of the score")


# The judge should be at least as capable as the agent. Here it's the same
# model, but told to think hard (thinking_level "high" below), which the agent
# isn't. A bigger model would be better still, but on Gemini's free tier the
# bigger models allow only a few requests a day.
JUDGE_MODEL = "gemini-3.5-flash-lite"

JUDGE_PROMPT = """You are an evaluation judge. You mark the answer of an AI agent.

Give a score from 1 to 10:
- 10: it fully does the task and uses the tool results correctly
- 7 to 9: mostly correct, with small problems
- 4 to 6: it does part of the task
- 1 to 3: mostly wrong, or not about the task

Judge only what the tool results support. An answer that states something the
tools didn't return is wrong, however confident it sounds."""

judge_client = genai.Client(
    http_options={
        "timeout": 60_000,
        "retry_options": {"attempts": 4, "initial_delay": 10},
    }
)


def llm_judge(output: dict[str, Any], target: dict[str, Any]) -> float:
    tool_calls = "\n".join(
        f"- {call['name']} returned: {call['result']!r}"
        for call in output["tool_results"]
    )
    question = f"""The task: {target["original_task"]}

The tools it called, in order:
{tool_calls or "(none)"}

The agent's final answer:
{output["text"]}

Does the answer do the task, using the tool results correctly?"""

    response = judge_client.interactions.create(
        model=JUDGE_MODEL,
        system_instruction=JUDGE_PROMPT,
        input=question,
        response_format={
            "type": "text",
            "mime_type": "application/json",
            "schema": Verdict.model_json_schema(),
        },
        generation_config={"thinking_level": "high"},  # think carefully before marking
        store=False,
    )
    if not isinstance(response, interactions.Interaction) or not response.output_text:
        raise RuntimeError("Expected a JSON text response from judge")

    verdict = Verdict.model_validate(json.loads(response.output_text))
    print(f"  judge: {verdict.score}/10, {verdict.reason}", flush=True)
    return verdict.score / 10


# Every whole-task case gets a judge score. The order and forbidden-tool
# scores only apply when the case says what to expect.
def score_whole_task(
    output: dict[str, Any], target: dict[str, Any]
) -> dict[str, float]:
    scores: dict[str, float] = {}
    if target.get("expected_tool_order"):
        scores["tool_order"] = tool_order_correct(output, target)
    if target.get("forbidden_tools"):
        scores["tools_avoided"] = tools_avoided(output, target)
    scores["output_quality"] = llm_judge(output, target)
    return scores
