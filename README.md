# AI agent from scratch (Week 8)

This is my Week 8 submission for the FDE Program. I built an AI agent called **TaskPilot** in Python without any agent framework, paired with a React chat UI.

## What to check first

- **[`my-agent/`](./my-agent/README.md)** — **TaskPilot**, the main agent I built across all published Week 8 lessons (`01` through `08`), including the practice tasks, unit tests, evals, and human approval UI.
- **[`week-8-practice-pdfs/`](./week-8-practice-pdfs/README.md)** — my practice questions and answers for every Week 8 module, with the answer and live TaskPilot test screenshots right under each question. For quick grading, start with **[`week-8-all-practice-qa-combined.pdf`](./week-8-practice-pdfs/week-8-all-practice-qa-combined.pdf)** (all 46 Q&As with live screenshots in one 21-page file).

## Folders

| Folder | What's in it |
| --- | --- |
| [`my-agent`](./my-agent/README.md) | **My main Week 8 project (TaskPilot):** multi-step streaming loop, conversation memory, 10 tools (`get_date_time`, `roll_dice`, `get_weather`, file tools, web tools), context budget, human approval cards, Laminar tracing, unit tests, evals, and a custom React sidebar UI. |
| [`week-8-practice-pdfs`](./week-8-practice-pdfs/README.md) | Combined and individual PDFs of the Week 8 practice questions and checkpoint answers. |
| `00-starter` | Course reference: starter chat page and echo server. |
| `01-intro-to-agents` | Course reference: single model call and reply. |
| `02-tool-calling` | Course reference: first tool call (`get_date_time`), one round. |
| `03-single-turn-evals` | Course reference: single-turn evals and Laminar tracing. |
| `04-the-agent-loop` | Course reference: agent loop and streaming replies. |
| `05-multi-turn-evals` | Course reference: memory and multi-turn evals with an LLM judge. |
| `06-file-tools` | Course reference: file tools sandboxed to `workspace/` with unit tests. |
| `07-web-search-and-context` | Course reference: web search, page reading, and token budgeting. |
| `08-human-approval` | Course reference: human approval before writing or deleting files. |
| `09-running-code-safely` | Synced from the upstream course repo. I kept this untouched as a reference because it was not published on the Week 8 site yet. |

Each project folder runs on its own.

## How to run `my-agent`

You need [uv](https://docs.astral.sh/uv/) for Python and [Node.js](https://nodejs.org) 22.12 or newer for the frontend.

1. Copy `.env.example` to `.env` here in the top `ai-agent/` folder and add your keys:
   - `GEMINI_API_KEY` — required for live chat and evals (free key from [Google AI Studio](https://aistudio.google.com/apikey)).
   - `LMNR_PROJECT_API_KEY` — optional, sends traces and eval scores to [Laminar](https://laminar.sh).
   - `FIRECRAWL_API_KEY` — optional, only needed for live `web_search` and `read_page` calls. The unit tests mock Firecrawl and pass without it.
2. Install packages and start the app:

   ```bash
   cd my-agent
   uv sync
   npm install
   npm run dev
   ```

   `npm run dev` starts both the FastAPI server (`http://localhost:8100`) and the React page (`http://localhost:5173`).

3. Open `http://localhost:5173` and stop it with **Ctrl+C**. Run one folder at a time since they all use ports `5173` and `8100`.

## Running tests and evals

Inside `my-agent/`:

```bash
npm test                 # runs pytest unit tests (no LLM calls needed)
npm run eval             # runs file, shell, web, and multi-turn evals
npm run eval:multiturn   # runs only the multi-turn eval with the LLM judge
```

Without a Laminar key, eval scores print in the terminal. With one, they upload to Laminar. Because Gemini's free tier rate-limits requests per minute, a full eval run waits on retries and can take a few minutes.

## Folder layout inside `my-agent`

| Path | What it does |
| --- | --- |
| `src/` | React chat UI (sidebar, chat history in `localStorage`, search, live tool pills, and approval cards). It only talks to the local FastAPI server. |
| `server/main.py` | FastAPI server that streams agent events and handles approval responses. |
| `server/agent/` | The core agent loop, system prompt, callbacks, tool runner, and context-window helpers. |
| `server/agent/tools/` | All 10 tools the agent can call. |
| `workspace/` | The only folder the file tools are allowed to read, write, append to, or delete from. |
| `tests/` | `pytest` unit tests for file sandboxing, web tools, context trimming, and approvals. |
| `evals/` | Test cases in `evals/data/` plus the scripts that run and score them. |

The API keys stay in `.env` on the server side and are never imported into `src/`.
