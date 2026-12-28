import json
import os
import uuid
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from agent.callbacks import AgentCallbacks
from agent.context import clear_old_results, shorten_history
from agent.execute_tool import execute_tool
from agent.prompt import SUMMARY_PROMPT, SYSTEM_PROMPT
from agent.tools import TOOLS
from agent.tools.tool import Tool
from dotenv import load_dotenv
from google import genai
from google.genai import interactions
from lmnr import Attributes, Laminar, observe

MODEL = "gemini-3.5-flash-lite"

# A safety net. The model decides when it is done, but if it keeps asking for
# tools, we stop here instead of looping (and paying) forever.
MAX_ROUNDS = 20

FALLBACK = "Sorry, I couldn't come up with an answer. Could you say it another way?"

load_dotenv(Path(__file__).resolve().parents[3] / ".env")

# Tracing: with a Laminar key in .env, every run shows up in the Laminar
# dashboard, with each model call and tool call inside it. Without a key, the
# @observe lines below do nothing.
if os.environ.get("LMNR_PROJECT_API_KEY"):
    Laminar.initialize()

# Reads the key from there. If the model is overloaded, or we hit the free
# tier's limit of requests per minute, wait 10 seconds, then 20, then 40, then
# give up, so the page shows an error instead of waiting forever. The timeout
# is in ms, the delay in seconds.
client = genai.Client(
    http_options={"timeout": 30_000, "retry_options": {"attempts": 4, "initial_delay": 10}}
)


def _record_usage(status: str, response_model: str, usage: Any) -> None:
    span_attrs: dict[Attributes | str, Any] = {
        Attributes.RESPONSE_MODEL: response_model,
    }
    if usage is not None:
        input_tokens = usage.total_input_tokens or 0
        thought_tokens = usage.total_thought_tokens or 0
        output_tokens = usage.total_output_tokens or 0
        total_tokens = usage.total_tokens or (
            input_tokens + output_tokens + thought_tokens
        )
        span_attrs[Attributes.INPUT_TOKEN_COUNT] = input_tokens
        span_attrs[Attributes.OUTPUT_TOKEN_COUNT] = output_tokens
        span_attrs[Attributes.TOTAL_TOKEN_COUNT] = total_tokens
        print(
            f"[{status}, {input_tokens} in, "
            f"{thought_tokens} thinking, "
            f"{output_tokens} out]",
            flush=True,
        )
    Laminar.set_span_attributes(span_attrs)


# Asks the model, streaming its answer: each piece of text goes to on_token as
# soon as it arrives. The stream sends each step in pieces, so we put the steps
# back together, to send them with the next request.
# Returns the new steps and the status: "requires_action" means it wants tools.
@observe(span_type="LLM")
def stream_model(
    steps: list[dict[str, Any]], tools: dict[str, Tool], callbacks: AgentCallbacks
) -> tuple[list[dict[str, Any]], str]:
    new_steps: dict[int, dict[str, Any]] = {}  # by their position in the answer
    arguments: dict[int, str] = {}  # a tool call's arguments arrive as JSON text
    status = "failed"

    Laminar.set_span_attributes(
        {
            Attributes.PROVIDER: "gemini",
            Attributes.REQUEST_MODEL: MODEL,
        }
    )

    stream = client.interactions.create(
        model=MODEL,
        system_instruction=SYSTEM_PROMPT,
        input=steps,
        tools=[tool.definition() for tool in tools.values()],
        generation_config={"max_output_tokens": 16000},
        store=False,
        stream=True,
    )
    if not isinstance(stream, Iterable):
        raise RuntimeError("Expected a streaming response from Gemini")

    for event in stream:
        match event:
            case interactions.StepStart():  # a new step: text, a tool call or a thought
                new_steps[event.index] = event.step.model_dump(mode="json", exclude_none=True)
            case interactions.StepDelta():  # the next piece of a step
                add_delta(new_steps[event.index], event.delta, event.index, arguments, callbacks)
            case interactions.StepStop():  # a step is complete
                if event.index in arguments:
                    raw_args = arguments[event.index].strip()
                    new_steps[event.index]["arguments"] = json.loads(raw_args) if raw_args else {}
            case interactions.InteractionCompletedEvent():
                status = str(event.interaction.status or "failed")
                response_model = getattr(event.interaction, "model", None) or MODEL
                _record_usage(status, response_model, event.interaction.usage)
            case interactions.ErrorEvent():
                error_msg = event.error.message if event.error else "Unknown error"
                raise RuntimeError(f"The model failed: {error_msg}")

    return [new_steps[index] for index in sorted(new_steps)], status


def add_delta(
    step: dict[str, Any],
    delta: interactions.StepDeltaData,
    index: int,
    arguments: dict[int, str],
    callbacks: AgentCallbacks,
) -> None:
    match delta:
        case interactions.TextDelta():
            callbacks.on_token(delta.text)
            content = step.setdefault("content", [])
            if content and content[-1]["type"] == "text":
                content[-1]["text"] += delta.text
            else:
                content.append({"type": "text", "text": delta.text})
        case interactions.ArgumentsDelta():
            arguments[index] = arguments.get(index, "") + (delta.arguments or "")
        case interactions.ThoughtSignatureDelta():
            # The model needs its own thoughts back, signed, in the next request.
            step["signature"] = step.get("signature", "") + (delta.signature or "")


# Memory: the earlier messages, turned into steps. The model keeps nothing
# between requests, so we send the whole conversation every time.
def history_to_steps(history: list[dict[str, Any]]) -> list[dict[str, Any]]:
    steps: list[dict[str, Any]] = []
    for message in history:
        step_type = "user_input" if message["role"] == "user" else "model_output"
        steps.append({"type": step_type, "content": [{"type": "text", "text": message["text"]}]})
    return steps


# One extra call to the model, with no tools, to shorten a long conversation.
@observe(span_type="LLM")
def summarise(messages: list[dict[str, Any]]) -> str:
    print(f"  summarising {len(messages)} old messages", flush=True)
    Laminar.set_span_attributes(
        {
            Attributes.PROVIDER: "gemini",
            Attributes.REQUEST_MODEL: MODEL,
        }
    )
    response = client.interactions.create(
        model=MODEL,
        system_instruction=SUMMARY_PROMPT,
        input="\n\n".join(f"{message['role']}: {message['text']}" for message in messages),
        store=False,
    )
    if not isinstance(response, interactions.Interaction):
        raise RuntimeError("Expected a non-streaming Interaction response")
    status = str(response.status or "completed")
    response_model = getattr(response, "model", None) or MODEL
    _record_usage(status, response_model, response.usage)
    return response.output_text or ""


# The agent loop: ask the model, run the tools it asks for, add their results,
# and ask again. It ends when the model answers without asking for a tool.
@observe()
def run_agent(
    user_message: str,
    history: list[dict[str, Any]] | None = None,
    callbacks: AgentCallbacks | None = None,
    tools: dict[str, Tool] = TOOLS,
    session_id: str | None = None,
) -> str:
    Laminar.set_trace_session_id(session_id or f"session-{uuid.uuid4().hex[:12]}")
    callbacks = callbacks or AgentCallbacks()
    # The conversation so far, as a list of steps: the earlier messages, then
    # this one. Tool calls from earlier turns aren't kept, only what was said.
    steps = history_to_steps(shorten_history(history or [], summarise))
    steps.append({"type": "user_input", "content": [{"type": "text", "text": user_message}]})
    answer = ""

    for _ in range(MAX_ROUNDS):
        steps = clear_old_results(steps)  # does nothing until the task gets long
        new_steps, status = stream_model(steps, tools, callbacks)
        steps += new_steps  # keep what the model said, tool requests included
        answer += "".join(
            part["text"]
            for step in new_steps
            if step["type"] == "model_output"
            for part in step.get("content", [])
            if part["type"] == "text"
        )

        # Done: the model answered without asking for a tool. A status other
        # than "completed" (like "incomplete", out of tokens) also ends the loop.
        calls = [step for step in new_steps if step["type"] == "function_call"]
        if status != "requires_action" or not calls:
            break

        # Run each tool and add its result. call_id says which request it answers,
        # because the model can ask for several tools at once.
        for call in calls:
            callbacks.on_tool_call_start(call["name"], call["arguments"])
            result = execute_tool(
                call["name"], call["arguments"], tools, callbacks.on_approval
            )
            print(f"  tool {call['name']}({call['arguments']}) -> {result}", flush=True)
            callbacks.on_tool_call_end(call["name"], result)
            steps.append(
                {
                    "type": "function_result",
                    "call_id": call["id"],
                    "name": call["name"],
                    "result": result,
                }
            )
    else:
        stopped = f"\n\n(I stopped after {MAX_ROUNDS} rounds of tools without finishing.)"
        callbacks.on_token(stopped)
        answer += stopped

    if not answer:
        callbacks.on_token(FALLBACK)
        answer = FALLBACK

    callbacks.on_complete(answer)
    return answer
