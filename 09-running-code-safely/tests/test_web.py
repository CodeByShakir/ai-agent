import httpx
import pytest

from agent.execute_tool import execute_tool
from agent.tools import web


# Answers in place of Firecrawl, so the tests never use the internet.
@pytest.fixture
def fake_firecrawl(monkeypatch):
    monkeypatch.setenv("FIRECRAWL_API_KEY", "test-key")

    def answer_with(data: dict, status: int = 200) -> None:
        def post(url, **kwargs):
            request = httpx.Request("POST", url)
            return httpx.Response(status, json={"success": True, "data": data}, request=request)

        monkeypatch.setattr(web.httpx, "post", post)

    return answer_with


def test_search_shows_title_and_address(fake_firecrawl):
    fake_firecrawl({"web": [{"title": "Python", "url": "https://python.org", "description": "Home"}]})

    assert execute_tool("web_search", {"query": "python"}) == "Python\nhttps://python.org\nHome"


def test_long_page_is_cut(fake_firecrawl):
    fake_firecrawl({"markdown": "a" * (web.MAX_CHARS + 1)})

    assert "(Cut:" in execute_tool("read_page", {"url": "https://example.com"})


def test_failed_request_is_explained(fake_firecrawl):
    fake_firecrawl({}, status=402)

    assert "Error running web_search" in execute_tool("web_search", {"query": "python"})


def test_missing_key_is_explained(monkeypatch):
    monkeypatch.delenv("FIRECRAWL_API_KEY", raising=False)

    assert "no FIRECRAWL_API_KEY" in execute_tool("web_search", {"query": "python"})
