import ipaddress
import io
import re
import socket
import time
from urllib.parse import urljoin, urlparse

import httpx
import pymupdf
import trafilatura
from docx import Document
from pptx import Presentation

MAX_BYTES = 6 * 1024 * 1024
MAX_CHARS = 60000
CGNAT = ipaddress.ip_network("100.64.0.0/10")


class ExtractError(Exception):
    def __init__(self, code: str, status: int = 400):
        super().__init__(code)
        self.code = code
        self.status = status


def clip_text(text: str) -> str:
    normalized = text.replace("\r\n", "\n")
    normalized = re.sub(r"[ \t]+\n", "\n", normalized)
    normalized = re.sub(r"\n{3,}", "\n\n", normalized).strip()
    return normalized[:MAX_CHARS]


def blocked(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    mapped = ip.ipv4_mapped if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped else ip
    if mapped.is_loopback or mapped.is_link_local or mapped.is_multicast or mapped.is_unspecified:
        return True
    if isinstance(mapped, ipaddress.IPv6Address):
        return mapped.is_private or mapped.is_reserved
    return (
        mapped in ipaddress.ip_network("10.0.0.0/8")
        or mapped in ipaddress.ip_network("172.16.0.0/12")
        or mapped in ipaddress.ip_network("192.168.0.0/16")
        or mapped in CGNAT
        or mapped in ipaddress.ip_network("0.0.0.0/8")
    )


def public_target(raw: str):
    parsed = urlparse(raw.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ExtractError("invalid_url")
    host = parsed.hostname.lower().rstrip(".")
    if host == "localhost" or host.endswith(".localhost") or host.endswith(".local"):
        raise ExtractError("invalid_url")
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        addresses = [ipaddress.ip_address(host)]
    except ValueError:
        try:
            infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except socket.gaierror as exc:
            raise ExtractError("invalid_url") from exc
        addresses = []
        for info in infos:
            address = ipaddress.ip_address(info[4][0])
            if address not in addresses:
                addresses.append(address)
    if not addresses or any(blocked(address) for address in addresses):
        raise ExtractError("invalid_url")
    chosen = next((address for address in addresses if address.version == 4), addresses[0])
    return parsed, host, port, str(chosen)


def page_title(html: str) -> str:
    tagged = (
        re.search(r'<meta[^>]+property=["\']og:title["\'][^>]+content=["\']([^"\']+)["\']', html, re.I)
        or re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:title["\']', html, re.I)
        or re.search(r"<title[^>]*>([\s\S]*?)</title>", html, re.I)
    )
    if not tagged:
        return ""
    text = re.sub(r"<[^>]+>", " ", tagged.group(1))
    return re.sub(r"\s+", " ", text).strip()


def strip_chrome(html: str) -> str:
    cleaned = re.sub(r"<script[\s\S]*?</script>", " ", html, flags=re.I)
    cleaned = re.sub(r"<style[\s\S]*?</style>", " ", cleaned, flags=re.I)
    cleaned = re.sub(r"<(nav|header|footer|aside|form)\b[\s\S]*?</\1>", " ", cleaned, flags=re.I)
    region = (
        re.search(r"<article\b[\s\S]*?</article>", cleaned, re.I)
        or re.search(r"<main\b[\s\S]*?</main>", cleaned, re.I)
        or re.search(r"<body\b[\s\S]*?</body>", cleaned, re.I)
    )
    return region.group(0) if region else cleaned


def readable_html(html: str) -> str:
    region = strip_chrome(html)
    extracted = trafilatura.extract(region, include_comments=False, include_tables=False) or ""
    if len(extracted.strip()) >= 40:
        return clip_text(extracted)
    text = re.sub(r"<br\s*/?>", "\n", region, flags=re.I)
    text = re.sub(r"</(p|div|h1|h2|h3|li|section|article|tr)>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    lines = [re.sub(r"\s+", " ", line).strip() for line in text.splitlines()]
    lines = [line for line in lines if line]
    kept = [line for line in lines if (re.search(r"[.!?。]", line) and len(line.split()) >= 6) or len(line.split()) >= 20]
    return clip_text("\n\n".join(kept if len(kept) >= 2 else lines))


MIN_GAP_X = 8
FULL_WIDTH = 0.6
MARGIN_Y = 0.08


def _join_lines(lines: list[str]) -> str:
    out = ""
    for raw in lines:
        line = re.sub(r"\s+", " ", raw).strip()
        if not line:
            continue
        if not out:
            out = line
        elif out.endswith("-") and line[:1].islower():
            out = out[:-1] + line
        else:
            out = out + " " + line
    return out


def _page_blocks(page) -> list[dict]:
    blocks = []
    sizes = []
    for block in page.get_text("dict")["blocks"]:
        if block.get("type") != 0:
            continue
        lines = []
        line_boxes = []
        block_sizes = []
        for line in block["lines"]:
            lines.append("".join(span["text"] for span in line["spans"]))
            line_boxes.append(tuple(line["bbox"]))
            for span in line["spans"]:
                if span["text"].strip():
                    block_sizes.append((span["size"], len(span["text"])))
        if lines and block_sizes:
            blocks.append(
                {
                    "x0": block["bbox"][0],
                    "y0": block["bbox"][1],
                    "x1": block["bbox"][2],
                    "y1": block["bbox"][3],
                    "lines": lines,
                    "line_boxes": line_boxes,
                    "size": sum(size * count for size, count in block_sizes) / sum(count for _, count in block_sizes),
                }
            )
            sizes.extend(block_sizes)
    median = 10.0
    if sizes:
        weighted = sorted(s for s, _ in sizes)
        median = weighted[len(weighted) // 2]
    for block in blocks:
        block["footnote"] = block["size"] < median * 0.85 and block["y0"] > page.rect.height * 0.55
    return blocks


def _is_page_number(text: str) -> bool:
    return bool(re.fullmatch(r"[-–—\s]*\d{1,3}[-–—\s]*", text.strip()))


def _chrome_key(text: str) -> str:
    return re.sub(r"\d+", "#", re.sub(r"\s+", " ", text)).strip().lower()


def _gaps(intervals: list[tuple[float, float]], minimum: float) -> list[tuple[float, float]]:
    merged: list[list[float]] = []
    for low, high in sorted(intervals):
        if merged and low <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], high)
        else:
            merged.append([low, high])
    return [(merged[i][1], merged[i + 1][0]) for i in range(len(merged) - 1) if merged[i + 1][0] - merged[i][1] >= minimum]


def _gutter(blocks: list[dict], page_width: float) -> float | None:
    spans = []
    for block in blocks:
        if len(block.get("lines", [])) < 3:
            continue
        for x0, _y0, x1, _y1 in block.get("line_boxes", []):
            if x1 - x0 < 15 or x0 <= 0 or x1 >= page_width:
                continue
            spans.append((x0, x1))
    if len(spans) < 4:
        return None
    events = []
    for x0, x1 in spans:
        events.append((x0, 1))
        events.append((x1, -1))
    events.sort(key=lambda e: (e[0], e[1]))
    best = None
    count = 0
    index = 0
    while index < len(events):
        position = events[index][0]
        while index < len(events) and events[index][0] == position:
            count += events[index][1]
            index += 1
        if index < len(events) and count <= 1:
            width = events[index][0] - position
            if width >= MIN_GAP_X and (best is None or width > best[1] - best[0]):
                best = (position, events[index][0])
    if best is None:
        return None
    return (best[0] + best[1]) / 2


def _columns(blocks: list[dict], page_width: float, minimum: float) -> list[list[dict]]:
    cut = _gutter(blocks, page_width)
    if cut is None:
        return [blocks]
    left = [b for b in blocks if (b["x0"] + b["x1"]) / 2 < cut]
    right = [b for b in blocks if (b["x0"] + b["x1"]) / 2 >= cut]
    if sum(len(b["lines"]) for b in left) >= 6 and sum(len(b["lines"]) for b in right) >= 6:
        return [left, right]
    return [blocks]


def _partition_by_full(blocks: list[dict], page_width: float):
    full = sorted(
        [
            b
            for b in blocks
            if b["x1"] - b["x0"] >= page_width * FULL_WIDTH
            or (b["x0"] < page_width * 0.45 and b["x1"] > page_width * 0.55)
        ],
        key=lambda b: b["y0"],
    )
    if not full:
        return None
    full_ids = {id(b) for b in full}
    narrow = [b for b in blocks if id(b) not in full_ids]
    segments = []
    previous = float("-inf")
    for separator in full:
        band = [b for b in narrow if previous <= (b["y0"] + b["y1"]) / 2 < separator["y0"]]
        if band:
            segments.append(band)
        segments.append([separator])
        previous = separator["y0"]
    tail = [b for b in narrow if (b["y0"] + b["y1"]) / 2 >= previous]
    if tail:
        segments.append(tail)
    return segments


def _xy_cut(blocks: list[dict], page_width: float, depth: int = 0) -> list[dict]:
    if len(blocks) <= 1 or depth > 24:
        return sorted(blocks, key=lambda b: (b["y0"], b["x0"]))
    columns = _columns(blocks, page_width, MIN_GAP_X)
    if len(columns) > 1:
        return [block for column in columns for block in _xy_cut(column, page_width, depth + 1)]
    segments = _partition_by_full(blocks, page_width)
    if segments:
        return [block for segment in segments for block in _xy_cut(segment, page_width, depth + 1)]
    return sorted(blocks, key=lambda b: (b["y0"], b["x0"]))


def extract_pdf(data: bytes) -> str:
    document = pymupdf.open(stream=data, filetype="pdf")
    try:
        pages = []
        chrome: dict[str, int] = {}
        for page in document:
            blocks = _page_blocks(page)
            height = page.rect.height
            for block in blocks:
                if block["y0"] < height * MARGIN_Y or block["y1"] > height * (1 - MARGIN_Y):
                    key = _chrome_key(_join_lines(block["lines"]))
                    if key:
                        chrome[key] = chrome.get(key, 0) + 1
            pages.append((page, blocks))
        texts = []
        for page, blocks in pages:
            height = page.rect.height
            kept = []
            for block in blocks:
                in_margin = block["y0"] < height * MARGIN_Y or block["y1"] > height * (1 - MARGIN_Y)
                text = _join_lines(block["lines"])
                if in_margin and (_is_page_number(text) or chrome.get(_chrome_key(text), 0) >= 3):
                    continue
                kept.append(block)
            footnotes = [b for b in kept if b["footnote"]]
            body = [b for b in kept if not b["footnote"]]
            ordered = _xy_cut(body, page.rect.width)
            parts = [_join_lines(b["lines"]) for b in ordered] + [_join_lines(b["lines"]) for b in footnotes]
            texts.append("\n\n".join(p for p in parts if p))
        return clip_text(re.sub(r"(?<=[a-z])-\n\n?(?=[a-z])", "", "\n\n".join(texts)))
    finally:
        document.close()


def extract_docx(data: bytes) -> str:
    document = Document(io.BytesIO(data))
    return clip_text("\n".join(paragraph.text for paragraph in document.paragraphs))


def extract_pptx(data: bytes) -> str:
    presentation = Presentation(io.BytesIO(data))
    parts = []
    for slide in presentation.slides:
        texts = []
        for shape in slide.shapes:
            if getattr(shape, "has_text_frame", False):
                texts.append(shape.text)
        if texts:
            parts.append(" ".join(texts))
    return clip_text("\n\n".join(parts))


def extract_upload(filename: str, data: bytes) -> str:
    if len(data) > MAX_BYTES:
        raise ExtractError("too_large", 413)
    name = filename.lower()
    if name.endswith(".pdf"):
        if not data.startswith(b"%PDF"):
            raise ExtractError("unsupported_file")
        return extract_pdf(data)
    if name.endswith(".docx") or name.endswith(".pptx"):
        if not data.startswith(b"PK"):
            raise ExtractError("unsupported_file")
        return extract_docx(data) if name.endswith(".docx") else extract_pptx(data)
    raise ExtractError("unsupported_file")


def allowed_content(content_type: str, path: str, body: bytes) -> str:
    kind = content_type.split(";")[0].strip().lower()
    if "pdf" in kind or path.lower().endswith(".pdf") or body.startswith(b"%PDF"):
        return "pdf"
    if kind in ("", "text/html", "application/xhtml+xml", "text/plain", "text/xml", "application/xml") or kind.endswith("+xml") or kind.endswith("/xml"):
        return "html"
    raise ExtractError("unsupported_url_content")


def fetch_url(raw: str) -> tuple[str, str]:
    current = raw.strip()
    deadline = time.monotonic() + 12
    with httpx.Client(follow_redirects=False, timeout=12, trust_env=False) as client:
        for _hop in range(5):
            parsed, host, port, ip = public_target(current)
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise ExtractError("fetch_failed")
            ip_host = f"[{ip}]" if ":" in ip else ip
            path = parsed.path or "/"
            if parsed.query:
                path = f"{path}?{parsed.query}"
            target = f"{parsed.scheme}://{ip_host}:{port}{path}"
            default_port = 443 if parsed.scheme == "https" else 80
            headers = {
                "Host": host if port == default_port else f"{host}:{port}",
                "User-Agent": "ChunktideReader/1.0",
            }
            extensions = {"sni_hostname": host} if parsed.scheme == "https" else {}
            try:
                with client.stream("GET", target, headers=headers, extensions=extensions, timeout=remaining) as response:
                    if response.status_code in (301, 302, 303, 307, 308):
                        location = response.headers.get("location")
                        if not location:
                            raise ExtractError("fetch_failed")
                        current = urljoin(current, location)
                        continue
                    if response.status_code < 200 or response.status_code >= 300:
                        raise ExtractError("fetch_failed")
                    length = response.headers.get("content-length")
                    if length and length.isdigit() and int(length) > MAX_BYTES:
                        raise ExtractError("too_large", 413)
                    chunks = []
                    size = 0
                    for chunk in response.iter_bytes():
                        size += len(chunk)
                        if size > MAX_BYTES:
                            raise ExtractError("too_large", 413)
                        chunks.append(chunk)
                    body = b"".join(chunks)
                    kind = allowed_content(response.headers.get("content-type", ""), parsed.path, body)
            except ExtractError:
                raise
            except httpx.HTTPError as exc:
                raise ExtractError("fetch_failed") from exc
            if kind == "pdf":
                name = parsed.path.rstrip("/").split("/")[-1] or "Article"
                return name, extract_pdf(body)
            html = body.decode("utf-8", errors="replace")
            return page_title(html) or "Article", readable_html(html)
    raise ExtractError("fetch_failed")
