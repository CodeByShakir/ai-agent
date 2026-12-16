from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from agent.run import run_agent

app = FastAPI()


class ChatRequest(BaseModel):
    message: str = Field(min_length=1)


class ChatResponse(BaseModel):
    reply: str


# The page sends a message. We run the agent and send back its reply.
@app.post("/api/chat")
def chat(request: ChatRequest) -> ChatResponse:
    return ChatResponse(reply=run_agent(request.message))


# Any error we didn't expect ends up here. The details go to the terminal.
@app.exception_handler(Exception)
def unexpected_error(request: Request, error: Exception) -> JSONResponse:
    error_text = str(error)
    if getattr(error, "code", None) == 429 or "429" in error_text or "RESOURCE_EXHAUSTED" in error_text:
        return JSONResponse(
            status_code=429,
            content={
                "error": "Your demo limit is over. The free Gemini API quota has been reached — please try again later."
            },
        )
    message = "Something went wrong. Look in the server terminal."
    return JSONResponse(status_code=500, content={"error": message})
