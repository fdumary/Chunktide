import logging
import os
import time
from pathlib import Path

for _env in (Path(__file__).resolve().parent.parent / ".env.local", Path(__file__).resolve().parent / ".env"):
    if _env.exists():
        for _line in _env.read_text(encoding="utf-8").splitlines():
            _key, _sep, _value = _line.strip().partition("=")
            if _sep and not _key.startswith("#"):
                os.environ.setdefault(_key.strip(), _value.strip())

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from ai import coach_feedback, prepare_reading
from extract import MAX_CHARS, ExtractError, clip_text, extract_upload, fetch_url
from sample import SAMPLE_TEXT
from simplify import local_coach_feedback, short_label

logging.basicConfig(level=logging.INFO, format="%(message)s")

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.environ.get("FRONTEND_ORIGIN") or "http://localhost:3000"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

prepare_hits: dict[str, list[float]] = {}
coach_hits: dict[str, list[float]] = {}


class CoachBody(BaseModel):
    block: str = ""
    paraphrase: str = ""
    language: str = "en"


def client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip() or "local"
    return request.client.host if request.client else "local"


def limited(store: dict[str, list[float]], ip: str, cap: int) -> bool:
    now = time.time()
    recent = [stamp for stamp in store.get(ip, []) if now - stamp < 600]
    if len(recent) >= cap:
        store[ip] = recent
        return True
    recent.append(now)
    store[ip] = recent
    return False


def as_lang(value: str) -> str:
    return value if value in ("de", "ru") else "en"


def as_level(value: str) -> str:
    return value if value in ("light", "deep") else "medium"


@app.get("/api/prepare")
def prepare_status():
    return {"ai": bool(os.environ.get("OPENROUTER_API_KEY"))}


@app.post("/api/prepare")
async def prepare(request: Request):
    if limited(prepare_hits, client_ip(request), 12):
        return JSONResponse({"error": "rate_limited"}, status_code=429)
    try:
        form = await request.form()
        language = as_lang(str(form.get("language") or "en"))
        level = as_level(str(form.get("level") or "medium"))
        title = str(form.get("title") or "").strip()
        if str(form.get("sample") or "") == "1":
            sample = SAMPLE_TEXT[language]
            title = sample["title"]
            text = sample["text"]
        elif getattr(form.get("file"), "filename", None):
            upload = form.get("file")
            data = await upload.read()
            title = title or upload.filename.rsplit(".", 1)[0]
            text = extract_upload(upload.filename, data)
        elif str(form.get("url") or "").strip():
            title_from_page, text = fetch_url(str(form.get("url")))
            title = title or title_from_page or "Article"
        else:
            text = clip_text(str(form.get("text") or ""))
            title = title or short_label(text) or "Untitled reading"
        if len(text.strip()) < 40:
            return JSONResponse({"error": "too_short"}, status_code=400)
        reading = prepare_reading(title, text, language, level)
        reading["truncated"] = len(text) >= MAX_CHARS
        return {"reading": reading}
    except ExtractError as exc:
        return JSONResponse({"error": exc.code}, status_code=exc.status)
    except Exception as exc:
        logging.getLogger("chunktide").info("prepare_failed %s", type(exc).__name__)
        return JSONResponse({"error": "prepare_failed"}, status_code=400)


@app.post("/api/coach")
async def coach(request: Request):
    if limited(coach_hits, client_ip(request), 20):
        return JSONResponse({"error": "rate_limited"}, status_code=429)
    try:
        body = CoachBody.model_validate(await request.json())
        block = body.block[:4000]
        paraphrase = body.paraphrase[:1000]
        language = as_lang(body.language)
        if not block or not paraphrase.strip():
            return JSONResponse({"error": "missing"}, status_code=400)
        feedback = coach_feedback(block, paraphrase, language) or local_coach_feedback(block, paraphrase, language)
        return {"feedback": feedback}
    except Exception as exc:
        logging.getLogger("chunktide").info("coach_failed %s", type(exc).__name__)
        return JSONResponse({"error": "coach_failed"}, status_code=400)
