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


def extract_pdf(data: bytes) -> str:
    document = pymupdf.open(stream=data, filetype="pdf")
    try:
        return clip_text("\n\n".join(page.get_text() for page in document))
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
    with httpx.Client(follow_redirects=False, timeout=12) as client:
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
