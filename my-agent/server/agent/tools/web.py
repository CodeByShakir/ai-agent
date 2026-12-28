import os
from typing import Any

import httpx
from pydantic import BaseModel, Field

from agent.tools.tool import Tool

# Firecrawl searches the web and fetches pages for us, and returns clean text.
FIRECRAWL = "https://api.firecrawl.dev/v2"

# A web page can be huge, and we pay for it in every round that follows.
MAX_CHARS = 20_000


def firecrawl(endpoint: str, body: dict[str, Any]) -> dict[str, Any]:
    key = os.environ.get("FIRECRAWL_API_KEY")
    if not key:
        raise RuntimeError("web tools are off: there is no FIRECRAWL_API_KEY in .env")
    response = httpx.post(
        f"{FIRECRAWL}/{endpoint}",
        headers={"Authorization": f"Bearer {key}"},
        json=body,
        timeout=60,
    )
    response.raise_for_status()
    return dict(response.json()["data"])


class WebSearchArgs(BaseModel):
    query: str = Field(description="What to search for, in a few words")


def web_search(args: WebSearchArgs) -> str:
    results = firecrawl("search", {"query": args.query, "limit": 5}).get("web", [])
    if not results:
        return "No results. Try different words"
    return "\n\n".join(
        f"{result.get('title', '')}\n{result['url']}\n{result.get('description', '')}"
        for result in results
    )


class ReadPageArgs(BaseModel):
    url: str = Field(description="The full address of the page, starting with https://")


def read_page(args: ReadPageArgs) -> str:
    page = firecrawl("scrape", {"url": args.url, "formats": ["markdown"]})
    text = str(page.get("markdown") or "The page has no text")
    if len(text) > MAX_CHARS:
        return f"{text[:MAX_CHARS]}\n\n(Cut: this is the first {MAX_CHARS} of {len(text)} characters)"
    return text


web_search_tool = Tool(
    name="web_search",
    description=(
        "Search the web for facts that change, such as news, prices and versions. "
        "Not for sums or general knowledge, and not when you already have the page's address: "
        "use read_page for that. "
        "Returns the title, address and a short description of 5 pages"
    ),
    args=WebSearchArgs,
    execute=web_search,
)

read_page_tool = Tool(
    name="read_page",
    description="Read the text of one web page, for example one that web_search found",
    args=ReadPageArgs,
    execute=read_page,
)
