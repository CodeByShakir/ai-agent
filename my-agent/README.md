# TaskPilot (`my-agent`)

This is **TaskPilot**, the AI agent I built in Week 8 of the FDE Program. It runs on FastAPI and Google's GenAI SDK (`gemini-3.5-flash-lite`) with no agent framework, paired with a React + Vite chat UI.

## What it can do

- **Multi-step agent loop with memory** (`server/agent/run.py`) — streams replies live, keeps calling tools until the task is finished (up to 20 rounds), and remembers previous messages in the conversation.
- **10 tools** registered in `server/agent/tools/__init__.py`:
  - **Run automatically (read-only / utility):**
    - `get_date_time` — returns the current date and time.
    - `roll_dice` — practice tool for rolling dice.
    - `get_weather` — practice tool using the Open-Meteo API for live weather.
    - `list_files` — lists files inside `workspace/`.
    - `read_file` — reads a file inside `workspace/`.
    - `web_search` — searches the web through Firecrawl.
    - `read_page` — reads a webpage as text through Firecrawl.
  - **Ask for approval first (write / delete):**
    - `write_file` — writes a file inside `workspace/`.
    - `append_file` — practice tool that appends text to a file inside `workspace/`.
    - `delete_file` — deletes a file inside `workspace/`.
- **Safety and context limits:**
  - `safe_path()` in `server/agent/tools/files.py` blocks path traversal (`..`, absolute paths, or escaping symlinks) so file tools can only touch `workspace/`.
  - `server/agent/context.py` keeps requests within a 20,000-token budget by clearing old tool results (keeping the newest 3) and summarizing older messages (keeping the newest 6).
  - Human approval in `server/main.py` and `server/agent/execute_tool.py` pauses before `write_file`, `append_file`, or `delete_file` runs, shows an **Allow / Deny** card with the tool arguments in the UI, and waits for `POST /api/approvals/{approval_id}`.
- **Chat UI** (`src/App.jsx`, `src/index.css`) — custom dark sidebar layout with saved chat sessions in `localStorage`, search, live tool pills, and approval cards.
- **Tracing, tests, and evals** — Laminar (`lmnr`) instrumentation records model names, token counts, and session IDs. Unit tests live in `tests/` and evals live in `evals/`.

## Project structure

| Path | What it does |
| --- | --- |
| `src/` | React frontend (`App.jsx`, `index.css`, `main.jsx`). |
| `server/main.py` | FastAPI endpoints for streaming chat and `POST /api/approvals/{approval_id}`. |
| `server/agent/run.py` | Main agent loop, streaming, retries, summarization, and Laminar tracing. |
| `server/agent/context.py` | Token estimate, old tool-result clearing, and history shortening. |
| `server/agent/execute_tool.py` | Validates tool arguments with Pydantic and checks human approval before running. |
| `server/agent/callbacks.py` | Callback interface for progress events and approval prompts (denies by default). |
| `server/agent/prompt.py` | System prompt and summary prompt. |
| `server/agent/tools/` | Tool definitions (`date_time.py`, `dice.py`, `weather.py`, `files.py`, `web.py`, `tool.py`). |
| `workspace/` | Sample files (`config.json`, `notes/ideas.md`, `notes/todo.txt`) that the file tools operate on. |
| `tests/` | `pytest` unit tests (`test_files.py`, `test_web.py`, `test_context.py`, `test_approval.py`). |
| `evals/` | Single-turn and multi-turn eval runners and datasets in `evals/data/`. |

## Setup

Make sure you have [uv](https://docs.astral.sh/uv/) and [Node.js](https://nodejs.org) 22.12+.

Create `ai-agent/.env` from `ai-agent/.env.example` (one folder above `my-agent/`):

- `GEMINI_API_KEY` — required for running the agent and evals.
- `LMNR_PROJECT_API_KEY` — optional, for Laminar traces and eval dashboards.
- `FIRECRAWL_API_KEY` — optional, only needed for live `web_search` and `read_page` calls. All unit tests mock Firecrawl and pass without it.

Then install dependencies:

```bash
uv sync
npm install
```

## Commands

Run these inside `my-agent/`:

```bash
npm run dev                  # starts FastAPI (8100) and Vite (5173) together
npm test                     # runs pytest unit tests (no API calls)
uv run mypy server evals     # runs type checks on backend and evals
npm run build                # builds the React frontend
npm run eval                 # runs file, shell, web, and multi-turn evals
npm run eval:multiturn       # runs only the multi-turn eval with the LLM judge
```

Note on Windows: `test_cannot_leave_through_a_link` in `tests/test_files.py` is skipped if Windows Developer Mode / symlink permission is not enabled, so `pytest` reports `22 passed, 1 skipped`.
