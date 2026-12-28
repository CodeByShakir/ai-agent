from agent import context


def result(text: str) -> dict:
    return {"type": "function_result", "call_id": "1", "name": "read_page", "result": text}


def test_short_task_is_left_alone():
    steps = [result("short")] * 10

    assert context.clear_old_results(steps) == steps


def test_long_task_clears_only_the_old_results():
    question = {"type": "user_input", "content": [{"type": "text", "text": "Compare them"}]}
    steps = [question] + [result(f"{i}" * 20_000) for i in range(6)]

    shorter = context.clear_old_results(steps)

    assert len(shorter) == len(steps)  # no step is removed
    assert shorter[0] == question
    assert [step["result"] == context.CLEARED for step in shorter[1:]] == [True] * 3 + [False] * 3


def test_long_history_is_summarised():
    history = [{"role": "user", "text": f"{i} " * 10_000} for i in range(10)]

    shorter = context.shorten_history(history, summarise=lambda old: f"{len(old)} messages")

    assert "4 messages" in shorter[0]["text"]
    assert shorter[1:] == history[-context.KEEP_MESSAGES :]


def test_short_history_never_calls_the_model():
    def summarise(old):
        raise AssertionError("This would cost money")

    history = [{"role": "user", "text": "Hi"}] * 10

    assert context.shorten_history(history, summarise) == history
