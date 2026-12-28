import json
import queue
import threading
import traceback
import uuid
from collections.abc import Iterator
from typing import Any, Literal

from agent.callbacks import AgentCallbacks
from agent.run import run_agent
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

app = FastAPI()

APPROVAL_SECONDS = 300  # no answer in 5 minutes means no

# The questions waiting for a person, by id. Each has a queue for the answer.
waiting: dict[str, queue.Queue[bool]] = {}


class HistoryMessage(BaseModel):
    role: Literal["user", "agent"]
    text: str


class ChatRequest(BaseModel):
    message: str = Field(min_length=1)
    history: list[HistoryMessage] = []  # the conversation so far, oldest first
    session_id: str | None = None


class Approval(BaseModel):
    approved: bool


def _error_message(error: Exception) -> tuple[int, str]:
    error_text = str(error)
    if (
        getattr(error, "code", None) == 429
        or "429" in error_text
        or "RESOURCE_EXHAUSTED" in error_text
    ):
        return (
            429,
            "The free Gemini API quota has been reached — please wait a minute and try again.",
        )
    return (500, "Something went wrong. Look in the server terminal.")


# The page sends a message and earlier conversation history. We run the agent
# and stream back what it does, one JSON event per line:
#   {"type": "token", "text": "..."}                        a piece of the answer
#   {"type": "tool_start", "name": "...", "args": {}}       a tool starts
#   {"type": "tool_end", "name": "...", "result": "..."}    a tool is done
#   {"type": "approval", "id": "...", "name": "...", ...}   asks the user Allow / Deny
#   {"type": "error", "error": "..."}                       something went wrong
@app.post("/api/chat")
def chat(request: ChatRequest) -> StreamingResponse:
    events: queue.Queue[dict[str, Any] | None] = queue.Queue()

    # Asks the page, then waits. Only the agent's own thread stops here.
    def ask_person(name: str, args: dict[str, Any]) -> bool:
        approval_id = uuid.uuid4().hex
        answer: queue.Queue[bool] = queue.Queue()
        waiting[approval_id] = answer
        events.put({"type": "approval", "id": approval_id, "name": name, "args": args})
        try:
            return answer.get(timeout=APPROVAL_SECONDS)
        except queue.Empty:
            return False
        finally:
            waiting.pop(approval_id, None)

    callbacks = AgentCallbacks(
        on_token=lambda text: events.put({"type": "token", "text": text}),
        on_tool_call_start=lambda name, args: events.put(
            {"type": "tool_start", "name": name, "args": args}
        ),
        on_tool_call_end=lambda name, result: events.put(
            {"type": "tool_end", "name": name, "result": result}
        ),
        on_approval=ask_person,
    )

    # The agent runs in its own thread, so we can send events while it works.
    def work() -> None:
        try:
            history = [message.model_dump() for message in request.history]
            run_agent(
                request.message,
                history,
                callbacks,
                session_id=request.session_id,
            )
        except Exception as error:
            traceback.print_exc()  # the details go to the terminal
            _, message = _error_message(error)
            events.put({"type": "error", "error": message})
        finally:
            events.put(None)  # the end

    threading.Thread(target=work, daemon=True).start()

    def stream() -> Iterator[str]:
        while (event := events.get()) is not None:
            yield json.dumps(event) + "\n"

    return StreamingResponse(stream(), media_type="application/x-ndjson")


# The person clicked Allow or Deny. pop() means each question is answered once.
@app.post("/api/approvals/{approval_id}")
def answer_approval(approval_id: str, approval: Approval) -> dict[str, bool]:
    answer = waiting.pop(approval_id, None)
    if answer is None:
        raise HTTPException(
            404, "This question was already answered, or it ran out of time."
        )
    answer.put(approval.approved)
    return {"ok": True}


# Any error we didn't expect ends up here. The details go to the terminal.
@app.exception_handler(Exception)
def unexpected_error(request: Request, error: Exception) -> JSONResponse:
    status_code, message = _error_message(error)
    return JSONResponse(status_code=status_code, content={"error": message})
