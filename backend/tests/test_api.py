import json
import os
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from fastapi.testclient import TestClient

import ai
from main import app

client = TestClient(app)


def headers(ip: str) -> dict[str, str]:
    return {"x-forwarded-for": ip}


def sample_form() -> dict[str, str]:
    return {"sample": "1", "language": "en", "level": "medium"}


@pytest.fixture(autouse=True)
def clear_key(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.delenv("OPENROUTER_BASE_URL", raising=False)
    monkeypatch.delenv("OPENROUTER_TIMEOUT_MS", raising=False)


def test_get_prepare_ai_flag(monkeypatch):
    assert client.get("/api/prepare").json() == {"ai": False}
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    assert client.get("/api/prepare").json() == {"ai": True}


def test_sample_prepare_local():
    response = client.post("/api/prepare", data=sample_form(), headers=headers("203.0.113.10"))
    assert response.status_code == 200
    reading = response.json()["reading"]
    assert reading["preparedWith"] == "local"
    assert reading["language"] == "en"
    assert reading["level"] == "medium"
    assert len(reading["blocks"]) >= 1
    assert reading["blocks"][0]["id"] == "b1"
    assert reading["glossary"]
    question = reading["blocks"][0]["question"]
    assert len(question["choices"]) == 2
    assert question["answerIndex"] in (0, 1)
    assert question["keepSentence"]
    assert reading["createdAt"].endswith("Z")


def test_short_text():
    response = client.post(
        "/api/prepare",
        data={"text": "Too short.", "language": "en", "level": "medium"},
        headers=headers("203.0.113.11"),
    )
    assert response.status_code == 400
    assert response.json() == {"error": "too_short"}


def test_fake_pdf():
    response = client.post(
        "/api/prepare",
        data={"language": "en", "level": "medium"},
        files={"file": ("notes.pdf", b"not a pdf", "application/pdf")},
        headers=headers("203.0.113.12"),
    )
    assert response.status_code == 400
    assert response.json() == {"error": "unsupported_file"}


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1:8000/",
        "http://localhost:8000/",
        "http://[::ffff:7f00:1]:8000/",
        "http://169.254.169.254/latest/meta-data",
    ],
)
def test_ssrf_urls(url):
    response = client.post(
        "/api/prepare",
        data={"url": url, "language": "en", "level": "medium"},
        headers=headers("203.0.113.13"),
    )
    assert response.status_code == 400
    assert response.json() == {"error": "invalid_url"}


def test_public_url():
    response = client.post(
        "/api/prepare",
        data={"url": "https://example.com/", "language": "en", "level": "medium"},
        headers=headers("203.0.113.14"),
    )
    assert response.status_code == 200
    assert response.json()["reading"]["preparedWith"] == "local"


def test_prepare_rate_limit():
    ip = headers("203.0.113.15")
    for _ in range(12):
        response = client.post("/api/prepare", data=sample_form(), headers=ip)
        assert response.status_code == 200
    blocked = client.post("/api/prepare", data=sample_form(), headers=ip)
    assert blocked.status_code == 429
    assert blocked.json() == {"error": "rate_limited"}


class MockHandler(BaseHTTPRequestHandler):
    mode = "ok"
    received: list[dict] = []

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length))
        MockHandler.received.append(body)
        if MockHandler.mode == "sleep":
            time.sleep(1.5)
        if MockHandler.mode == "500":
            self.send_response(500)
            self.end_headers()
            self.wfile.write(b"no")
            return
        if MockHandler.mode == "coach":
            content = "You kept the main idea."
        else:
            reading = {
                "title": "Mock title",
                "summary": "Mock summary",
                "blocks": [{
                    "heading": "Mock heading",
                    "text": "Working memory keeps a small amount of information active while a reader uses it.",
                    "original": "Working memory keeps a small amount of information active while a reader uses it.",
                    "terms": ["working memory"],
                    "meaningFlag": False,
                    "question": {
                        "prompt": "Which statement matches this block?",
                        "choices": ["Working memory keeps a small amount of information active while a reader uses it.", "Other"],
                        "answerIndex": 0,
                        "keepSentence": "Working memory keeps a small amount of information active while a reader uses it.",
                    },
                }],
                "glossary": [{"term": "working memory", "definition": "A short store.", "blockIndex": 1}],
            }
            content = "```json\n" + json.dumps(reading) + "\n```"
        payload = json.dumps({"choices": [{"message": {"content": content}}]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, *_args):
        return


@pytest.fixture
def mock_ai():
    MockHandler.received = []
    MockHandler.mode = "ok"
    server = ThreadingHTTPServer(("127.0.0.1", 0), MockHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield server
    server.shutdown()


def enable_mock(monkeypatch, server, mode="ok"):
    MockHandler.mode = mode
    MockHandler.received = []
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setenv("OPENROUTER_BASE_URL", f"http://127.0.0.1:{server.server_address[1]}/v1")
    monkeypatch.setenv("OPENROUTER_MODEL", "openrouter/free")


def test_ai_request_body_and_fenced_json(monkeypatch, mock_ai):
    enable_mock(monkeypatch, mock_ai)
    response = client.post("/api/prepare", data=sample_form(), headers=headers("203.0.113.16"))
    assert response.status_code == 200
    assert response.json()["reading"]["preparedWith"] == "ai"
    body = MockHandler.received[0]
    assert body["stream"] is False
    assert body["temperature"] == 0.2
    assert body["response_format"] == {"type": "json_object"}
    assert body["max_tokens"] == 16000
    assert "provider" not in body

    monkeypatch.setenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
    openrouter_body = ai.request_body([{"role": "user", "content": "x"}], 4000)
    assert openrouter_body["provider"] == {"data_collection": "deny"}
    monkeypatch.setenv("OPENROUTER_BASE_URL", "http://127.0.0.1:9/v1")
    assert "provider" not in ai.request_body([{"role": "user", "content": "x"}], 160)


def test_ai_http_error_falls_back(monkeypatch, mock_ai):
    enable_mock(monkeypatch, mock_ai, "500")
    response = client.post("/api/prepare", data=sample_form(), headers=headers("203.0.113.17"))
    assert response.status_code == 200
    assert response.json()["reading"]["preparedWith"] == "local"


def test_ai_timeout_falls_back(monkeypatch, mock_ai):
    enable_mock(monkeypatch, mock_ai, "sleep")
    monkeypatch.setenv("OPENROUTER_TIMEOUT_MS", "300")
    started = time.monotonic()
    response = client.post("/api/prepare", data=sample_form(), headers=headers("203.0.113.18"))
    elapsed = time.monotonic() - started
    assert response.status_code == 200
    assert response.json()["reading"]["preparedWith"] == "local"
    assert elapsed < 1.4


def test_coach_ai(monkeypatch, mock_ai):
    enable_mock(monkeypatch, mock_ai, "coach")
    response = client.post(
        "/api/coach",
        json={"block": "Working memory keeps information active.", "paraphrase": "It holds a little information.", "language": "en"},
        headers=headers("203.0.113.19"),
    )
    assert response.status_code == 200
    assert response.json() == {"feedback": "You kept the main idea."}
    assert MockHandler.received[0]["max_tokens"] == 400
    assert "response_format" not in MockHandler.received[0]
    assert MockHandler.received[0]["stream"] is False


def test_coach_without_key():
    response = client.post(
        "/api/coach",
        json={"block": "Working memory keeps a small amount of information active.", "paraphrase": "Working memory keeps information active.", "language": "en"},
        headers=headers("203.0.113.20"),
    )
    assert response.status_code == 200
    assert "feedback" in response.json()
    assert response.json()["feedback"]
