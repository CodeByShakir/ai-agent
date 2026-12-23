from collections.abc import Callable
from dataclasses import dataclass
from typing import Any


def ignore(*args: Any) -> None:
    pass


# How the agent tells the outside world what it is doing. The loop doesn't
# know about web pages: it calls these, and the caller decides what to show.
@dataclass
class AgentCallbacks:
    on_token: Callable[[str], None] = ignore  # a piece of the answer's text
    on_tool_call_start: Callable[[str, dict[str, Any]], None] = (
        ignore  # name, arguments
    )
    on_tool_call_end: Callable[[str, str], None] = ignore  # name, result
    on_complete: Callable[[str], None] = ignore  # the whole answer
