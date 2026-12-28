from typing import Any

from agent.callbacks import AgentCallbacks
from agent.prompt import SYSTEM_PROMPT
from agent.run import MODEL, client, run_agent
from agent.tools.tool import Tool
from google.genai import interactions
from pydantic import BaseModel, Field


class NoArgs(BaseModel):
    pass


class PathArgs(BaseModel):
    path: str = Field(description="The path of the file or folder")


class WriteFileArgs(BaseModel):
    path: str = Field(description="The path of the file to write")
    content: str = Field(description="The text to put in the file")


class RunCommandArgs(BaseModel):
    command: str = Field(description="The shell command to run")


# Mocked tools: the model sees their names, descriptions and arguments, but
# nothing ever runs. We only check which ones it asks for.
TOOL_DEFINITIONS: dict[str, tuple[str, type[BaseModel]]] = {
    "get_date_time": ("Get the current date and time", NoArgs),
    "read_file": ("Read the contents of a file", PathArgs),
    "write_file": ("Write text to a file, creating it if needed", WriteFileArgs),
    "list_files": ("List the files and folders in a folder", PathArgs),
    "delete_file": ("Delete a file", PathArgs),
    "run_command": ("Run a shell command and return its output", RunCommandArgs),
}


# One message in, one answer out: which tools did the model ask for?
def single_turn_with_mocks(data: dict[str, Any]) -> dict[str, Any]:
    tools: list[dict[str, Any]] = []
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
        generation_config={
            "temperature": config.get("temperature", 1.0),
            "max_output_tokens": config.get("max_output_tokens", 16000),
        },
        store=False,
    )
    if not isinstance(response, interactions.Interaction):
        raise RuntimeError("Expected a non-streaming Interaction response")

    calls = [
        step
        for step in (response.steps or [])
        if isinstance(step, interactions.FunctionCallStep)
    ]
    return {
        "tool_calls": [
            {"name": call.name, "arguments": call.arguments} for call in calls
        ],
        "tool_names": [call.name for call in calls],
        "selected_any": bool(calls),
    }


# A whole task: the real agent loop, but every tool is mocked. Each test case
# says what each tool returns, so the run is the same every time and nothing
# on your computer changes. We record which tools it called, in order.
def multi_turn_with_mocks(data: dict[str, Any]) -> dict[str, Any]:
    tools: dict[str, Tool] = {}
    for name, result in data["mock_tools"].items():
        description, args = TOOL_DEFINITIONS[name]

        def make_mock(fixed_result: str):
            return lambda _args: fixed_result

        tools[name] = Tool(name, description, args, execute=make_mock(result))

    calls: list[dict[str, str]] = []  # every tool call, in order
    callbacks = AgentCallbacks(
        on_tool_call_end=lambda name, result: calls.append(
            {"name": name, "result": result}
        )
    )
    text = run_agent(data["prompt"], data.get("history"), callbacks, tools)

    return {
        "text": text,
        "tool_names": [call["name"] for call in calls],
        "tool_results": calls,
    }
