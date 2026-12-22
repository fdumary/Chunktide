import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import JSZip from "jszip";
import mammoth from "mammoth";

const MAX_BYTES = 6 * 1024 * 1024;
const MAX_CHARS = 60000;

export function clipText(text: string) {
  const normalized = text.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (normalized.length > MAX_CHARS) return normalized.slice(0, MAX_CHARS);
  return normalized;
}

function decodeXml(value: string) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function stripHtml(html: string) {
  return decodeXml(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<(nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h1|h2|h3|li|section|article|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t]{2,}/g, " "),
  );
}

function readableText(html: string) {
  const region =
    html.match(/<article\b[\s\S]*?<\/article>/i)?.[0] ??
    html.match(/<main\b[\s\S]*?<\/main>/i)?.[0] ??
    html.match(/<body\b[\s\S]*?<\/body>/i)?.[0] ??
    html;
  const lines = stripHtml(region)
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const kept = lines.filter((line) => {
    const count = line.split(/\s+/).length;
    if (/[.!?。]/.test(line) && count >= 6) return true;
    return count >= 20;
  });
  return clipText((kept.length >= 2 ? kept : lines).join("\n\n"));
}

function pageTitle(html: string) {
  const tagged =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1] ??
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ??
    "";
  return decodeXml(tagged.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function isPrivateIp(ip: string) {
  const value = ip.toLowerCase();
  const mapped = value.startsWith("::ffff:") ? value.slice(7) : value;
  if (mapped === "::1" || mapped === "0.0.0.0" || mapped === "::") return true;
  if (mapped.startsWith("127.") || mapped.startsWith("10.") || mapped.startsWith("192.168.") || mapped.startsWith("169.254.")) return true;
  const parts = mapped.split(".").map(Number);
  if (parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts.length === 4 && parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  if (mapped.startsWith("fc") || mapped.startsWith("fd") || mapped.startsWith("fe80")) return true;
  return false;
}

export async function assertPublicUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("invalid_url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("invalid_url");
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) throw new Error("invalid_url");
  if (isIP(host) && isPrivateIp(host)) throw new Error("invalid_url");
  const records = await lookup(host, { all: true });
  if (records.length === 0 || records.some((record) => isPrivateIp(record.address))) throw new Error("invalid_url");
  return url;
}

async function extractPdf(buffer: Buffer) {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const result = await extractText(pdf, { mergePages: true });
  const text = Array.isArray(result.text) ? result.text.join("\n\n") : String(result.text ?? "");
  return clipText(text);
}

async function extractDocx(buffer: Buffer) {
  const result = await mammoth.extractRawText({ buffer });
  return clipText(result.value ?? "");
}

async function extractPptx(buffer: Buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const slides = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const parts: string[] = [];
  for (const name of slides) {
    const xml = await zip.files[name].async("string");
    const texts = [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((match) => decodeXml(match[1]));
    if (texts.length) parts.push(texts.join(" "));
  }
  return clipText(parts.join("\n\n"));
}

export async function extractUpload(file: File) {
  if (file.size > MAX_BYTES) throw new Error("too_large");
  const name = file.name.toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());
  if (name.endsWith(".pdf")) return extractPdf(buffer);
  if (name.endsWith(".docx")) return extractDocx(buffer);
  if (name.endsWith(".pptx")) return extractPptx(buffer);
  throw new Error("unsupported_file");
}

export async function extractUrl(raw: string) {
  let current = await assertPublicUrl(raw);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    for (let hop = 0; hop < 5; hop += 1) {
      current = await assertPublicUrl(current.toString());
      const response = await fetch(current, {
        signal: controller.signal,
        redirect: "manual",
        headers: { "user-agent": "ChunktideReader/1.0" },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) throw new Error("fetch_failed");
        current = new URL(location, current);
        continue;
      }
      if (!response.ok) throw new Error("fetch_failed");
      const length = Number(response.headers.get("content-length") ?? "0");
      if (length > MAX_BYTES) throw new Error("too_large");
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.byteLength > MAX_BYTES) throw new Error("too_large");
      const type = response.headers.get("content-type") ?? "";
      if (type.includes("pdf") || current.pathname.toLowerCase().endsWith(".pdf")) {
        return { title: current.pathname.split("/").filter(Boolean).at(-1) || "Article", text: await extractPdf(buffer) };
      }
      const html = buffer.toString("utf8");
      return { title: pageTitle(html) || "Article", text: readableText(html) };
    }
    throw new Error("fetch_failed");
  } finally {
    clearTimeout(timer);
  }
}
