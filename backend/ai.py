import json
import logging
import os
import threading
from urllib.parse import urlparse

import httpx

from simplify import overlap, prepare_locally

log = logging.getLogger("chunktide")
_gate = threading.BoundedSemaphore(int(os.environ.get("AI_MAX_CONCURRENT", "3") or "3"))


def model_name() -> str:
    return os.environ.get("OPENROUTER_MODEL") or "openrouter/free"


def base_url() -> str:
    return (os.environ.get("OPENROUTER_BASE_URL") or "https://openrouter.ai/api/v1").rstrip("/")


def timeout_s() -> float:
    raw = os.environ.get("OPENROUTER_TIMEOUT_MS") or "45000"
    try:
        return max(int(raw), 1) / 1000
    except ValueError:
        return 45


def request_body(messages: list[dict], max_tokens: int, json_mode: bool = True) -> dict:
    body = {
        "model": model_name(),
        "messages": messages,
        "stream": False,
        "temperature": 0.2,
        "max_tokens": max_tokens,
    }
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    host = urlparse(base_url()).hostname or ""
    if host == "openrouter.ai" or host.endswith(".openrouter.ai"):
        body["provider"] = {"data_collection": "deny"}
    return body


def complete(messages: list[dict], max_tokens: int, json_mode: bool = True) -> str | None:
    key = os.environ.get("OPENROUTER_API_KEY")
    if not key:
        return None
    if not _gate.acquire(timeout=timeout_s()):
        log.info("ai_busy TimeoutError")
        return None
    try:
        response = httpx.post(
            f"{base_url()}/chat/completions",
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json=request_body(messages, max_tokens, json_mode),
            timeout=timeout_s(),
            trust_env=False,  # ponytail: skip OS proxy so a local 9Router/OpenRouter call is not routed through Clash; drop when proxies are managed via env
        )
        if response.status_code < 200 or response.status_code >= 300:
            log.info("ai_http HTTPStatusError")
            return None
        payload = response.json()
        content = (((payload.get("choices") or [{}])[0].get("message") or {}).get("content"))
        return content if isinstance(content, str) and content.strip() else None
    except Exception as exc:
        log.info("ai_error %s", type(exc).__name__)
        return None
    finally:
        _gate.release()


def parse_model_json(content: str) -> dict:
    trimmed = content.strip()
    fenced = None
    if "```" in trimmed:
        import re
        match = re.search(r"```(?:json)?\s*([\s\S]*?)```", trimmed, re.I)
        fenced = match.group(1) if match else None
    raw = (fenced or trimmed).strip()
    start = raw.find("{")
    end = raw.rfind("}")
    slice_ = raw[start:end + 1] if start >= 0 and end > start else raw
    parsed = json.loads(slice_)
    if not isinstance(parsed, dict):
        raise ValueError("not_object")
    return parsed


def as_reading(model: dict, fallback: dict) -> dict:
    blocks = []
    for index, block in enumerate((model.get("blocks") or [])[:40]):
        fallback_block = fallback["blocks"][index] if index < len(fallback["blocks"]) else None
        original = str(block.get("original") or (fallback_block or {}).get("original") or block.get("text") or "").strip()
        text = str(block.get("text") or original).strip()
        if not text:
            continue
        question = block.get("question") or {}
        choices = question.get("choices") or []
        answer_index = 1 if question.get("answerIndex") == 1 else 0
        fallback_question = (fallback_block or {}).get("question") or {}
        blocks.append({
            "id": f"b{len(blocks) + 1}",
            "heading": str(block.get("heading") or (fallback_block or {}).get("heading") or f"Block {index + 1}").strip(),
            "text": text,
            "original": original,
            "terms": [str(term).strip() for term in (block.get("terms") or []) if str(term).strip()][:6],
            "question": {
                "prompt": question.get("prompt") or fallback_question.get("prompt") or "Which statement matches this block?",
                "choices": [
                    choices[0] if len(choices) > 0 and choices[0] else text,
                    choices[1] if len(choices) > 1 and choices[1] else fallback_question.get("choices", ["", original])[1] or original,
                ],
                "answerIndex": answer_index,
                "keepSentence": question.get("keepSentence") or text,
            },
            "meaningFlag": bool(block.get("meaningFlag")) or overlap(original, text) < 0.45,
        })
    if not blocks:
        return fallback
    glossary = []
    for item in model.get("glossary") or []:
        index = max(0, min(len(blocks) - 1, int(item.get("blockIndex") or 1) - 1))
        term = str(item.get("term") or "").strip()
        definition = str(item.get("definition") or "").strip()
        if term and definition:
            glossary.append({"term": term, "definition": definition, "blockId": blocks[index]["id"]})
        if len(glossary) >= 20:
            break
    return {
        **fallback,
        "title": str(model.get("title") or "").strip() or fallback["title"],
        "summary": str(model.get("summary") or "").strip() or fallback["summary"],
        "blocks": blocks,
        "glossary": glossary or fallback["glossary"],
        "preparedWith": "ai",
    }


def prepare_reading(title: str, text: str, language: str, level: str) -> dict:
    fallback = prepare_locally(title, text, language, level)
    if not os.environ.get("OPENROUTER_API_KEY"):
        return fallback
    language_name = "German" if language == "de" else "Russian" if language == "ru" else "English"
    if level == "light":
        level_hint = "Stay close to the original wording."
    elif level == "deep":
        level_hint = "Use the simplest clear wording, and keep the key terms."
    else:
        level_hint = "Use shorter sentences and keep the original order."
    content = complete(
        [
            {
                "role": "system",
                "content": "You prepare academic reading support. Return JSON only. Keep key terms. Do not diagnose or give medical advice. Do not invent citations.",
            },
            {
                "role": "user",
                "content": (
                    f"Language: {language_name}. Level: {level}. {level_hint}\n"
                    "Split the text into short blocks. For each block return heading, text, original, terms, meaningFlag, and a question with prompt, two choices, answerIndex 0 or 1, and keepSentence.\n"
                    "Also return title, a short summary, and glossary items with term, definition, and blockIndex starting at 1.\n"
                    f"Text:\n{text[:24000]}"
                ),
            },
        ],
        16000,
    )
    if not content:
        return fallback
    try:
        return as_reading(parse_model_json(content), fallback)
    except Exception as exc:
        log.info("ai_parse %s", type(exc).__name__)
        return fallback


def coach_feedback(block: str, paraphrase: str, language: str) -> str | None:
    if not os.environ.get("OPENROUTER_API_KEY"):
        return None
    language_name = "German" if language == "de" else "Russian" if language == "ru" else "English"
    content = complete(
        [
            {
                "role": "system",
                "content": "You are a calm reading coach. Reply in two short sentences. Point back to the block. Do not grade the reader or give medical advice.",
            },
            {
                "role": "user",
                "content": f"Language: {language_name}\nBlock:\n{block}\nParaphrase:\n{paraphrase}",
            },
        ],
        400,
        json_mode=False,
    )
    return content.strip() if content else None
