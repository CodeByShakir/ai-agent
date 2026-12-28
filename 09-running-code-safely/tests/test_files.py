import pytest

from agent.execute_tool import execute_tool as ask_and_execute
from agent.tools import files


# These tests are about the files, so the answer is always yes.
def execute_tool(name: str, args: dict) -> str:
    return ask_and_execute(name, args, approve=lambda name, args: True)


# Each test gets its own empty workspace, so no test touches your real one.
@pytest.fixture(autouse=True)
def workspace(tmp_path, monkeypatch):
    folder = (tmp_path / "workspace").resolve()
    folder.mkdir()
    monkeypatch.setattr(files, "WORKSPACE", folder)
    return folder


def test_write_then_read(workspace):
    execute_tool("write_file", {"path": "notes/today.txt", "content": "Hello"})

    assert (workspace / "notes" / "today.txt").read_text() == "Hello"
    assert execute_tool("read_file", {"path": "notes/today.txt"}) == "Hello"


def test_list_marks_folders(workspace):
    (workspace / "notes").mkdir()
    (workspace / "config.json").write_text("{}")

    assert execute_tool("list_files", {}) == "config.json\nnotes/"


def test_missing_file_is_explained():
    assert execute_tool("read_file", {"path": "nope.txt"}) == "There is no file called nope.txt"


def test_long_file_is_cut(workspace):
    (workspace / "long.txt").write_text("a" * (files.MAX_CHARS + 1))

    assert "(Cut:" in execute_tool("read_file", {"path": "long.txt"})


@pytest.mark.parametrize("path", ["../secret.txt", "notes/../../secret.txt", "/etc/hosts"])
def test_cannot_leave_the_workspace(workspace, path):
    secret = workspace.parent / "secret.txt"
    secret.write_text("the key")

    assert "outside the workspace" in execute_tool("read_file", {"path": path})
    assert "outside the workspace" in execute_tool("write_file", {"path": path, "content": "x"})
    assert "outside the workspace" in execute_tool("delete_file", {"path": path})
    assert secret.read_text() == "the key"


def test_cannot_leave_through_a_link(workspace):
    (workspace.parent / "secret.txt").write_text("the key")
    (workspace / "link.txt").symlink_to(workspace.parent / "secret.txt")

    assert "outside the workspace" in execute_tool("read_file", {"path": "link.txt"})
