import subprocess

from pydantic import BaseModel, Field

from agent.tools import files
from agent.tools.tool import Tool

IMAGE = "python:3.14-slim"
MAX_SECONDS = 30
MAX_CHARS = 20_000

# Each command gets a new container, locked down, and thrown away afterwards.
LOCKS = [
    "--rm",  # delete the container when the command ends
    "--network=none",  # no internet, so nothing can be sent out
    "--read-only",  # it can't change its own system files
    "--tmpfs=/tmp",  # except /tmp, which is gone when it ends
    "--user=1000:1000",  # not the administrator (root)
    "--cap-drop=ALL",  # none of root's special powers
    "--security-opt=no-new-privileges",  # and no way to get them back
    "--memory=256m",
    "--cpus=1",
    "--pids-limit=100",  # at most 100 processes at once
]

# Runs the command ($0) and keeps only the start of what it prints.
RUN_AND_CUT = f'bash -c "$0" 2>&1 | head -c {MAX_CHARS}'


class RunCommandArgs(BaseModel):
    command: str = Field(description="The shell command to run")


def run_command(args: RunCommandArgs) -> str:
    done = subprocess.run(
        [
            "docker", "run", *LOCKS,
            f"--mount=type=bind,source={files.WORKSPACE},target=/workspace",
            "--workdir=/workspace",
            IMAGE,
            "timeout", "--kill-after=2", str(MAX_SECONDS),
            "bash", "-o", "pipefail", "-c", RUN_AND_CUT, args.command,
        ],
        capture_output=True,
        text=True,
        errors="replace",
        timeout=MAX_SECONDS + 60,  # in case Docker itself hangs
    )  # fmt: skip
    if done.returncode == 125:  # Docker's own code for "I couldn't start it"
        raise RuntimeError(f"Docker couldn't start the container: {done.stderr.strip()}")
    if done.returncode in (124, 137):
        return f"Stopped: it hit the {MAX_SECONDS} second limit, or ran out of memory"

    output = done.stdout or "(It printed nothing)"
    if len(output) >= MAX_CHARS:
        output += f"\n\n(Cut: this is the first {MAX_CHARS} characters)"
    return f"Exit code {done.returncode}\n{output}"


run_command_tool = Tool(
    name="run_command",
    description=(
        "Run a shell command on the files in the workspace and return what it prints. "
        "It has bash, Python and the usual Linux tools, but no internet, no git and no npm. "
        "Not for calculations that need no files: use code execution for those"
    ),
    args=RunCommandArgs,
    execute=run_command,
    needs_approval=True,
)
