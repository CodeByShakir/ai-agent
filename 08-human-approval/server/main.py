import json
import queue
import threading
import traceback
import uuid
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from agent.callbacks import AgentCallbacks
from agent.run import run_agent

app = FastAPI()

APPROVAL_SECONDS = 300  # no answer in 5 minutes means no

# The questions waiting for a person, by id. Each has a queue for the answer.
waiting: dict[str, queue.Queue] = {}


class HistoryMessage(BaseModel):
    role: Literal["user", "agent"]
    text: str


class ChatRequest(BaseModel):
    message: str = Field(min_length=1)
    history: list[HistoryMessage] = []  # the conversation so far, oldest first


# The page sends a message. We run the agent and stream back what it does, one
# JSON event per line, so the page can show the answer as it is written:
#   {"type": "token", "text": "..."}                    a piece of the answer
#   {"type": "tool_start", "name": "...", "args": {}}   a tool starts
#   {"type": "tool_end", "name": "...", "result": "..."} a tool is done
#   {"type": "approval", "id": "...", "name": "...", "args": {}}   may it run?
#   {"type": "error", "error": "..."}                   something went wrong
@app.post("/api/chat")
def chat(request: ChatRequest) -> StreamingResponse:
    events = queue.Queue()  # the agent puts events in, the response takes them out

    # Asks the page, then waits. Only the agent's own thread stops here.
    def ask_person(name: str, args: dict) -> bool:
        approval_id = uuid.uuid4().hex
        answer = waiting[approval_id] = queue.Queue()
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
            run_agent(request.message, history, callbacks)
        except Exception:
            traceback.print_exc()  # the details go to the terminal
            message = "Something went wrong. Look in the server terminal."
            events.put({"type": "error", "error": message})
        finally:
            events.put(None)  # the end

    threading.Thread(target=work, daemon=True).start()

    def stream():
        while (event := events.get()) is not None:
            yield json.dumps(event) + "\n"

    return StreamingResponse(stream(), media_type="application/x-ndjson")


class Approval(BaseModel):
    approved: bool


# The person clicked Allow or Deny. pop() means each question is answered once.
@app.post("/api/approvals/{approval_id}")
def answer_approval(approval_id: str, approval: Approval) -> dict:
    answer = waiting.pop(approval_id, None)
    if answer is None:
        raise HTTPException(404, "This question was already answered, or it ran out of time.")
    answer.put(approval.approved)
    return {"ok": True}


# Any error we didn't expect ends up here. The details go to the terminal.
@app.exception_handler(Exception)
def unexpected_error(request: Request, error: Exception) -> JSONResponse:
    message = "Something went wrong. Look in the server terminal."
    return JSONResponse(status_code=500, content={"error": message})
