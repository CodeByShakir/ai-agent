# AI agent from scratch

The code for week 8 of the FDE Program. We build an AI agent in Python, one lecture at a time, with no agent framework. The chat page is in React and comes ready-made.

## Folders

| Folder | What's in it |
| --- | --- |
| `00-starter` | The starting point: a chat page and a small server. The agent only repeats what you say. |
| `01-intro-to-agents` | Lecture 1 finished: the server sends your message to a model and returns its reply. |

Each folder is a complete project that runs on its own.

## Run one

You need [uv](https://docs.astral.sh/uv/) for the Python server and [Node.js](https://nodejs.org) 22.12 or newer for the chat page.

1. Copy `.env.example` to `.env`, here in the top folder, and paste in your Gemini API key, which you can create in [Google AI Studio](https://aistudio.google.com/apikey). Every lecture folder uses this one file. `00-starter` works without it.
2. Install and start a folder:

   ```bash
   cd 01-intro-to-agents
   uv sync
   npm install
   npm run dev
   ```

   `npm run dev` starts the Python server and the chat page together.

3. Open http://localhost:5173.

Stop it with **Ctrl+C**. Run one folder at a time, because they all use the same ports (5173 and 8100).

## How a folder is laid out

| Path | What it does |
| --- | --- |
| `src/` | The chat page, in React. It only talks to our own server. |
| `server/main.py` | The server, in FastAPI. It receives a message from the page and runs the agent. |
| `server/agent/` | The agent. This is the part that changes in each lecture. |

The API key stays on the server. Never use it in `src/`: everything there is sent to the browser, where anyone can read it.

## Start a new lecture

Copy the last finished folder without its installed packages, then run `uv sync` and `npm install` in the copy:

```bash
rsync -a --exclude node_modules --exclude .venv --exclude __pycache__ --exclude dist 01-intro-to-agents/ 02-your-topic/
```
