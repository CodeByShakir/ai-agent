import json
import os

from dotenv import load_dotenv
from google import genai
from lmnr import Laminar, observe

from agent.callbacks import AgentCallbacks
from agent.context import clear_old_results, shorten_history
from agent.execute_tool import execute_tool
from agent.prompt import SUMMARY_PROMPT, SYSTEM_PROMPT
from agent.tools import BUILT_IN_TOOLS, TOOLS
from agent.tools.tool import Tool

MODEL = "gemini-3.5-flash-lite"

# A safety net. The model decides when it is done, but if it keeps asking for
# tools, we stop here instead of looping (and paying) forever.
MAX_ROUNDS = 20

FALLBACK = "Sorry, I couldn't come up with an answer. Could you say it another way?"

load_dotenv("../.env")  # puts GEMINI_API_KEY in the environment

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


# Asks the model, streaming its answer: each piece of text goes to on_token as
# soon as it arrives. The stream sends each step in pieces, so we put the steps
# back together, to send them with the next request.
# Returns the new steps and the status: "requires_action" means it wants tools.
@observe(span_type="LLM")
def stream_model(
    steps: list[dict],
    tools: dict[str, Tool],
    callbacks: AgentCallbacks,
    built_in: list[dict],
) -> tuple[list[dict], str]:
    new_steps: dict[int, dict] = {}  # by their position in the answer
    arguments: dict[int, str] = {}  # a tool call's arguments arrive as JSON text
    status = "failed"

    stream = client.interactions.create(
        model=MODEL,
        system_instruction=SYSTEM_PROMPT,
        input=steps,
        tools=[tool.definition() for tool in tools.values()] + built_in,
        generation_config={"max_output_tokens": 16000},
        store=False,
        stream=True,
    )
    for event in stream:
        match event.event_type:
            case "step.start":  # a new step: text, a tool call or a thought
                new_steps[event.index] = event.step.model_dump(mode="json", exclude_none=True)
            case "step.delta":  # the next piece of a step
                add_delta(new_steps[event.index], event.delta, event.index, arguments, callbacks)
            case "step.stop":  # a step is complete
                if event.index in arguments:
                    new_steps[event.index]["arguments"] = json.loads(arguments[event.index])
            case "interaction.completed":
                status = event.interaction.status
                usage = event.interaction.usage
                print(
                    f"[{status}, {usage.total_input_tokens} in, "
                    f"{usage.total_thought_tokens} thinking, "
                    f"{usage.total_output_tokens} out]",
                    flush=True,
                )
            case "error":
                raise RuntimeError(f"The model failed: {event.error.message}")

    return [new_steps[index] for index in sorted(new_steps)], status


def add_delta(step: dict, delta, index: int, arguments: dict, callbacks: AgentCallbacks) -> None:
    match delta.type:
        case "text":
            callbacks.on_token(delta.text)
            content = step.setdefault("content", [])
            if content and content[-1]["type"] == "text":
                content[-1]["text"] += delta.text
            else:
                content.append({"type": "text", "text": delta.text})
        case "arguments_delta":
            arguments[index] = arguments.get(index, "") + (delta.arguments or "")
        case "thought_signature":
            # The model needs its own thoughts back, signed, in the next request.
            step["signature"] = step.get("signature", "") + (delta.signature or "")
        # Google ran some code for us. We only keep the steps and show them.
        case "code_execution_call":
            step["arguments"] = delta.arguments.model_dump(mode="json", exclude_none=True)
            callbacks.on_tool_call_start("code_execution", step["arguments"])
        case "code_execution_result":
            step["result"] = delta.result or ""
            step["is_error"] = bool(delta.is_error)
            print(f"  code_execution -> {step['result']}", flush=True)
            callbacks.on_tool_call_end("code_execution", step["result"])


# Memory: the earlier messages, turned into steps. The model keeps nothing
# between requests, so we send the whole conversation every time.
def history_to_steps(history: list[dict]) -> list[dict]:
    steps = []
    for message in history:
        step_type = "user_input" if message["role"] == "user" else "model_output"
        steps.append({"type": step_type, "content": [{"type": "text", "text": message["text"]}]})
    return steps


# One extra call to the model, with no tools, to shorten a long conversation.
@observe(span_type="LLM")
def summarise(messages: list[dict]) -> str:
    print(f"  summarising {len(messages)} old messages", flush=True)
    response = client.interactions.create(
        model=MODEL,
        system_instruction=SUMMARY_PROMPT,
        input="\n\n".join(f"{message['role']}: {message['text']}" for message in messages),
        store=False,
    )
    return response.output_text or ""


# The agent loop: ask the model, run the tools it asks for, add their results,
# and ask again. It ends when the model answers without asking for a tool.
@observe()
def run_agent(
    user_message: str,
    history: list[dict] | None = None,
    callbacks: AgentCallbacks | None = None,
    tools: dict[str, Tool] = TOOLS,
    built_in: list[dict] = BUILT_IN_TOOLS,
) -> str:
    callbacks = callbacks or AgentCallbacks()
    # The conversation so far, as a list of steps: the earlier messages, then
    # this one. Tool calls from earlier turns aren't kept, only what was said.
    steps = history_to_steps(shorten_history(history or [], summarise))
    steps.append({"type": "user_input", "content": [{"type": "text", "text": user_message}]})
    answer = ""

    for _ in range(MAX_ROUNDS):
        steps = clear_old_results(steps)  # does nothing until the task gets long
        new_steps, status = stream_model(steps, tools, callbacks, built_in)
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
