from pathlib import Path

from pydantic import BaseModel, Field

from agent.tools.tool import Tool

# The only folder the agent can touch: workspace/, next to server/.
WORKSPACE = (Path(__file__).resolve().parents[3] / "workspace").resolve()

# A long file costs tokens in every round that follows, so we cut it here.
MAX_CHARS = 20_000


# Every file tool goes through here first. resolve() works out where a path
# really leads, following any ".." and links, and only then do we check it.
def safe_path(path: str) -> Path:
    full_path = (WORKSPACE / path).resolve()
    if not full_path.is_relative_to(WORKSPACE):
        raise ValueError(f"{path} is outside the workspace, so you can't use it")
    return full_path


class ListFilesArgs(BaseModel):
    path: str = Field(default=".", description="The folder, relative to the workspace")


def list_files(args: ListFilesArgs) -> str:
    folder = safe_path(args.path)
    if not folder.is_dir():
        return f"There is no folder called {args.path}"
    names = [f"{item.name}/" if item.is_dir() else item.name for item in folder.iterdir()]
    return "\n".join(sorted(names)) or "The folder is empty"


class ReadFileArgs(BaseModel):
    path: str = Field(description="The file, relative to the workspace")


def read_file(args: ReadFileArgs) -> str:
    file = safe_path(args.path)
    if not file.is_file():
        return f"There is no file called {args.path}"
    text = file.read_text(encoding="utf-8")
    if len(text) > MAX_CHARS:
        return f"{text[:MAX_CHARS]}\n\n(Cut: this is the first {MAX_CHARS} of {len(text)} characters)"
    return text or "The file is empty"


class WriteFileArgs(BaseModel):
    path: str = Field(description="The file, relative to the workspace")
    content: str = Field(description="The full new content of the file")


def write_file(args: WriteFileArgs) -> str:
    file = safe_path(args.path)
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(args.content, encoding="utf-8")
    return f"Wrote {len(args.content)} characters to {args.path}"


class AppendFileArgs(BaseModel):
    path: str = Field(description="The file, relative to the workspace")
    content: str = Field(description="The text to add at the end")


def append_file(args: AppendFileArgs) -> str:
    file = safe_path(args.path)
    if not file.is_file():
        return f"There is no file called {args.path}"
    with file.open("a", encoding="utf-8") as opened:
        opened.write(args.content)
    return f"Added {len(args.content)} characters to {args.path}"


class DeleteFileArgs(BaseModel):
    path: str = Field(description="The file, relative to the workspace")


def delete_file(args: DeleteFileArgs) -> str:
    file = safe_path(args.path)
    if not file.is_file():
        return f"There is no file called {args.path}"
    file.unlink()
    return f"Deleted {args.path}"


list_files_tool = Tool(
    name="list_files",
    description="List the files and folders in a folder of the workspace. Folders end with /",
    args=ListFilesArgs,
    execute=list_files,
)

read_file_tool = Tool(
    name="read_file",
    description="Read a text file in the workspace",
    args=ReadFileArgs,
    execute=read_file,
)

write_file_tool = Tool(
    name="write_file",
    description=(
        "Create a text file in the workspace, or replace everything in it. "
        "To change part of a file, read it first, then write all of it back"
    ),
    args=WriteFileArgs,
    execute=write_file,
    needs_approval=True,
)

append_file_tool = Tool(
    name="append_file",
    description="Add text to the end of an existing text file in the workspace without replacing it",
    args=AppendFileArgs,
    execute=append_file,
    needs_approval=True,
)

delete_file_tool = Tool(
    name="delete_file",
    description="Delete one file in the workspace. This can't be undone",
    args=DeleteFileArgs,
    execute=delete_file,
    needs_approval=True,
)
