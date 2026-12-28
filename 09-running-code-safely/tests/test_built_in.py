from types import SimpleNamespace

from agent.callbacks import AgentCallbacks
from agent.run import add_delta


# Google sends its code and the result in pieces of their own. We must keep
# both, because the next request has to include them.
def test_code_execution_steps_are_kept():
    seen = []
    callbacks = AgentCallbacks(
        on_tool_call_start=lambda name, args: seen.append((name, args)),
        on_tool_call_end=lambda name, result: seen.append((name, result)),
    )
    code = {"code": "print(1 + 1)", "language": "python"}
    arguments = SimpleNamespace(model_dump=lambda **options: code)
    call = {"type": "code_execution_call", "id": "1", "arguments": {}}
    result = {"type": "code_execution_result", "call_id": "1"}

    add_delta(call, SimpleNamespace(type="code_execution_call", arguments=arguments), 0, {}, callbacks)
    add_delta(
        result,
        SimpleNamespace(type="code_execution_result", result="2\n", is_error=False),
        1,
        {},
        callbacks,
    )

    assert call["arguments"] == code
    assert result["result"] == "2\n"
    assert seen == [("code_execution", code), ("code_execution", "2\n")]
