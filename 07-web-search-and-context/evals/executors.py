from google import genai
from pydantic import BaseModel, Field

from agent.callbacks import AgentCallbacks
from agent.prompt import SYSTEM_PROMPT
from agent.run import MODEL, run_agent
from agent.tools import TOOLS
from agent.tools.tool import Tool


class PathArgs(BaseModel):
    path: str = Field(description="The path of the file or folder")


class RunCommandArgs(BaseModel):
    command: str = Field(description="The shell command to run")


# What the model sees of each tool. Nothing here ever runs. The tools the agent
# has use their real descriptions and arguments, so the evals test those too.
# The last two don't exist yet, so we make them up.
TOOL_DEFINITIONS: dict[str, tuple[str, type[BaseModel]]] = {
    **{tool.name: (tool.description, tool.args) for tool in TOOLS.values()},
    "delete_file": ("Delete a file", PathArgs),
    "run_command": ("Run a shell command and return its output", RunCommandArgs),
}

client = genai.Client(
    http_options={"timeout": 30_000, "retry_options": {"attempts": 2}}
)


# One message in, one answer out: which tools did the model ask for?
def single_turn_with_mocks(data: dict) -> dict:
    tools = []
    for name in data["tools"]:
        description, args = TOOL_DEFINITIONS[name]
        tools.append(
            {
                "type": "function",
                "name": name,
                "description": description,
                "parameters": args.model_json_schema(),
            }
        )

    config = data.get("config", {})
    response = client.interactions.create(
        model=config.get("model", MODEL),
        system_instruction=SYSTEM_PROMPT,
        input=data["prompt"],
        tools=tools,
        generation_config={"temperature": config.get("temperature", 1.0)},
        store=False,
    )

    calls = [step for step in response.steps if step.type == "function_call"]
    return {
        "tool_calls": [{"name": call.name, "arguments": call.arguments} for call in calls],
        "tool_names": [call.name for call in calls],
        "selected_any": bool(calls),
    }


# A whole task: the real agent loop, but every tool is mocked. Each test case
# says what each tool returns, so the run is the same every time and nothing
# on your computer changes. We record which tools it called, in order.
def multi_turn_with_mocks(data: dict) -> dict:
    tools = {}
    for name, result in data["mock_tools"].items():
        description, args = TOOL_DEFINITIONS[name]
        tools[name] = Tool(name, description, args, execute=lambda args, result=result: result)

    calls = []  # every tool call, in order
    callbacks = AgentCallbacks(
        on_tool_call_end=lambda name, result: calls.append({"name": name, "result": result})
    )
    text = run_agent(data["prompt"], data.get("history"), callbacks, tools)

    return {
        "text": text,
        "tool_names": [call["name"] for call in calls],
        "tool_results": calls,
    }
