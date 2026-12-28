# AI agent from scratch

The code for week 8 of the FDE Program. We build an AI agent in Python, one lecture at a time, with no agent framework. The chat page is in React and comes ready-made.

## Folders

| Folder | What's in it |
| --- | --- |
| `00-starter` | The starting point: a chat page and a small server. The agent only repeats what you say.
| `01-intro-to-agents` | Lecture 1 finished: the server sends your message to a model and returns its reply. |
| `02-tool-calling` | Lecture 2 finished: the agent has a tool (the date and time). The model asks for it, we run it and send back the result, once. |
| `03-single-turn-evals` | Lecture 3 finished: evals that check which tools the model picks, and tracing with Laminar. |
| `04-the-agent-loop` | Lecture 4 finished: the agent loops until the model stops asking for tools, and the page shows the answer as it is written. |
| `05-multi-turn-evals` | Lecture 5 finished: the agent remembers the conversation, and evals test whole tasks, with a second model as the judge. |
| `06-file-tools` | Lecture 6 finished: the agent lists, reads and writes real files, but only inside its `workspace/` folder. Unit tests check that it can't get out. |
| `07-web-search-and-context` | Lecture 7 finished: the agent searches the web and reads pages. Old tool results are cleared and long conversations summarised, to stay inside a token budget. |
| `08-human-approval` | Lecture 8 finished: the agent can delete files, and asks for permission on the page before it writes or deletes. |
| `09-running-code-safely` | Lecture 9 finished: calculations run in Gemini's sandbox, and shell commands in a locked-down Docker container. |

Each folder is a complete project that runs on its own.

## Run one

You need [uv](https://docs.astral.sh/uv/) for the Python server and [Node.js](https://nodejs.org) 22.12 or newer for the chat page.

1. Copy `.env.example` to `.env`, here in the top folder, and paste in your Gemini API key, which you can create in [Google AI Studio](https://aistudio.google.com/apikey). Every lecture folder uses this one file. `00-starter` works without it. From lecture 3 you can also add a [Laminar](https://laminar.sh) project key, to see traces and eval results there. It's optional. From lecture 7, add a [Firecrawl](https://www.firecrawl.dev) key for the web tools. For lecture 9, start Docker and run `docker pull python:3.14-slim`.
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
| `server/agent/tools/` | From lecture 2: the tools the agent can use. |
| `workspace/` | From lecture 6: the only folder the agent's file tools can touch. |
| `tests/` | From lecture 6: unit tests for the tools. Run them with `npm test`. They don't call the model. In lecture 9, the sandbox tests are skipped if Docker isn't running. |
| `evals/` | From lecture 3: test cases in `evals/data/`, and the code that runs and scores them. |

The API key stays on the server. Never use it in `src/`: everything there is sent to the browser, where anyone can read it.

## Run the evals

From lecture 3, in a lecture folder:

```bash
npm run eval
```

Each single-turn case sends one message to the model, with tools it can see but that never run, and scores which tools it asked for. From lecture 5, whole-task cases run the full agent loop with mocked tools, and a second model marks the answer. Without a Laminar key the scores print in the terminal. With one, they go to your Laminar dashboard.

On Gemini's free tier, `gemini-3.5-flash-lite` allows 15 requests a minute, so the evals run two cases at a time and wait when they hit the limit. A full run takes a few minutes.

## Start a new lecture

Copy the last finished folder without its installed packages, then run `uv sync` and `npm install` in the copy:

```bash
rsync -a --exclude node_modules --exclude .venv --exclude __pycache__ --exclude dist 09-running-code-safely/ 07-your-topic/
```
