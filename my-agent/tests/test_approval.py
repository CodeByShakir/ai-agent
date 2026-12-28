import pytest
from agent.execute_tool import DENIED, execute_tool
from agent.tools import TOOLS, files


@pytest.fixture(autouse=True)
def workspace(tmp_path, monkeypatch):
    folder = (tmp_path / "workspace").resolve()
    folder.mkdir()
    (folder / "todo.txt").write_text("Buy milk", encoding="utf-8")
    monkeypatch.setattr(files, "WORKSPACE", folder)
    return folder


def test_yes_runs_the_tool(workspace):
    execute_tool("delete_file", {"path": "todo.txt"}, approve=lambda _name, _args: True)

    assert not (workspace / "todo.txt").exists()


def test_no_changes_nothing(workspace):
    result = execute_tool("delete_file", {"path": "todo.txt"}, approve=lambda _name, _args: False)

    assert result == DENIED
    assert (workspace / "todo.txt").read_text(encoding="utf-8") == "Buy milk"


def test_nobody_to_ask_means_no(workspace):
    assert execute_tool("delete_file", {"path": "todo.txt"}) == DENIED
    assert (workspace / "todo.txt").exists()


def test_the_person_sees_exactly_what_will_run():
    asked = []

    def approve(name, args):
        asked.append((name, args))
        return False

    execute_tool("write_file", {"path": "a.txt", "content": "Hello"}, approve=approve)

    assert asked == [("write_file", {"path": "a.txt", "content": "Hello"})]


def test_reading_never_asks():
    def approve(name, args):
        raise AssertionError("Reading should not ask")

    assert execute_tool("read_file", {"path": "todo.txt"}, approve=approve) == "Buy milk"


# If someone adds a tool that changes things, they have to decide on purpose.
def test_which_tools_need_approval():
    assert {tool.name for tool in TOOLS.values() if tool.needs_approval} == {
        "write_file",
        "append_file",
        "delete_file",
    }
