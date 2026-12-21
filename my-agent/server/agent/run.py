import os
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from lmnr import Laminar, observe

from agent.execute_tool import execute_tool
from agent.prompt import SYSTEM_PROMPT
from agent.tools import TOOLS

MODEL = "gemini-3.5-flash-lite"

load_dotenv(Path(__file__).resolve().parents[3] / ".env")

# Tracing: with a Laminar key in .env, every run shows up in the Laminar
# dashboard, with each model call and tool call inside it. Without a key, the
# @observe lines below do nothing.
if os.environ.get("LMNR_PROJECT_API_KEY"):
    Laminar.initialize()

# Reads the key from there. If the model is overloaded, try twice and then fail,
# so the page shows an error instead of waiting forever. The timeout is in ms.
client = genai.Client(
    http_options={"timeout": 30_000, "retry_options": {"attempts": 2}}
)


@observe(span_type="LLM")
def ask_model(steps: list[dict]):
    response = client.interactions.create(
        model=MODEL,
        system_instruction=SYSTEM_PROMPT,
        input=steps,
        tools=[tool.definition() for tool in TOOLS.values()],
        generation_config={"max_output_tokens": 16000},
        store=False,
    )

    usage = response.usage
    print(
        f"[{response.status}, {usage.total_input_tokens} in, "
        f"{usage.total_thought_tokens} thinking, "
        f"{usage.total_output_tokens} out]",
        flush=True,
    )
    return response


@observe()
def run_agent(user_message: str) -> str:
    # The conversation so far, as a list of steps. We send all of it each time,
    # because with store=False the model keeps nothing between calls.
    steps = [{"type": "user_input", "content": [{"type": "text", "text": user_message}]}]

    # 1. Send the message and the tools. The model answers, or asks for tools.
    response = ask_model(steps)
    calls = [step for step in response.steps if step.type == "function_call"]
    if not calls:
        return response.output_text or ""

    # 2. Keep what the model said, including its tool requests...
    steps += [step.model_dump(mode="json", exclude_none=True) for step in response.steps]

    # 3. ...then run each tool and add its result. call_id says which request it answers.
    for call in calls:
        result = execute_tool(call.name, call.arguments)
        print(f"  tool {call.name}({call.arguments}) -> {result}", flush=True)
        steps.append(
            {"type": "function_result", "call_id": call.id, "name": call.name, "result": result}
        )

    # 4. Send everything back. Now the model can answer with the results.
    # If it asks for another tool instead, we stop: lecture 4 adds a loop for that.
    response = ask_model(steps)
    return response.output_text or "I needed more than one round of tools to answer that."
