import subprocess
import tempfile
from pathlib import Path

import pytest

from agent.execute_tool import DENIED, execute_tool
from agent.tools import files, shell


def docker_is_ready() -> bool:
    try:
        check = ["docker", "image", "inspect", shell.IMAGE]
        return subprocess.run(check, capture_output=True, timeout=10).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


needs_docker = pytest.mark.skipif(
    not docker_is_ready(), reason=f"Start Docker and run: docker pull {shell.IMAGE}"
)


# Not tmp_path this time: some Docker setups only share your home folder with
# containers, so we make the temporary folder here, inside the project.
@pytest.fixture(autouse=True)
def workspace(monkeypatch):
    with tempfile.TemporaryDirectory(dir=Path(__file__).parent, prefix="tmp-") as parent:
        folder = (Path(parent) / "workspace").resolve()
        folder.mkdir()
        folder.chmod(0o777)  # on Linux, the container's user isn't you
        monkeypatch.setattr(files, "WORKSPACE", folder)
        yield folder


def run(command: str) -> str:
    return execute_tool("run_command", {"command": command}, approve=lambda name, args: True)


def test_nothing_runs_without_a_yes(monkeypatch):
    def never(*args, **kwargs):
        raise AssertionError("This should not run")

    monkeypatch.setattr(shell.subprocess, "run", never)

    assert execute_tool("run_command", {"command": "ls"}) == DENIED


@needs_docker
def test_it_works_in_the_workspace(workspace):
    (workspace / "todo.txt").write_text("Buy milk\n")

    assert run("cat todo.txt; echo done > new.txt") == "Exit code 0\nBuy milk\n"
    assert (workspace / "new.txt").read_text() == "done\n"


@needs_docker
def test_a_failed_command_shows_its_error():
    result = run("cat nope.txt")

    assert result.startswith("Exit code 1")
    assert "No such file" in result


@needs_docker
def test_it_cannot_see_the_rest_of_the_computer(workspace):
    (workspace.parent / "secret.txt").write_text("the key")

    assert "No such file" in run("cat ../secret.txt")
    assert "No such file" in run(f"cat {workspace.parent}/secret.txt")


@needs_docker
def test_our_keys_are_not_inside(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "the-key")

    assert "the-key" not in run("env")


@needs_docker
def test_no_internet():
    code = "import socket; socket.create_connection(('1.1.1.1', 443), timeout=3)"

    assert "Network is unreachable" in run(f'python -c "{code}"')


@needs_docker
def test_it_cannot_change_the_system():
    assert "Read-only file system" in run("touch /usr/bin/hacked")
    assert run("id -u") == "Exit code 0\n1000\n"


@needs_docker
def test_a_slow_command_is_stopped(monkeypatch):
    monkeypatch.setattr(shell, "MAX_SECONDS", 1)

    assert run("sleep 20").startswith("Stopped")


@needs_docker
def test_endless_output_is_cut():
    result = run("yes")

    assert "(Cut:" in result
    assert len(result) < shell.MAX_CHARS + 200
