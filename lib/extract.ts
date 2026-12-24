import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import JSZip from "jszip";
import mammoth from "mammoth";

const MAX_BYTES = 6 * 1024 * 1024;
const MAX_CHARS = 60000;
const TIMEOUT_MS = 12000;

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

function isPrivateIpv4(ip: string) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

export function isPrivateIp(ip: string) {
  let value = ip.toLowerCase().trim();
  if (value.startsWith("[") && value.endsWith("]")) value = value.slice(1, -1);
  const mapped = value.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (mapped) {
    const hi = parseInt(mapped[1], 16);
    const lo = parseInt(mapped[2], 16);
    value = `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  } else if (value.startsWith("::ffff:") && isIP(value.slice(7)) === 4) {
    value = value.slice(7);
  }
  const family = isIP(value);
  if (family === 4) return isPrivateIpv4(value);
  if (family === 6) {
    if (value === "::1" || value === "::") return true;
    return !(value.startsWith("2") || value.startsWith("3"));
  }
  if (value === "localhost" || value.endsWith(".localhost") || value.endsWith(".local")) return true;
  return true;
}

export async function resolvePublicAddress(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("invalid_url");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("invalid_url");
  const host = url.hostname.toLowerCase();
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("invalid_url");
    return { url, address: host };
  }
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) throw new Error("invalid_url");
  let records: { address: string }[];
  try {
    records = await lookup(host, { all: true });
  } catch {
    throw new Error("fetch_failed");
  }
  if (records.length === 0 || records.some((record) => isPrivateIp(record.address))) throw new Error("invalid_url");
  const preferred = records.find((record) => isIP(record.address) === 4) ?? records[0];
  return { url, address: preferred.address };
}

type RawResponse = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
};

function safeGet(target: URL, address: string): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const isHttps = target.protocol === "https:";
    let settled = false;
    const finish = (error: Error | null, value?: RawResponse) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(value as RawResponse);
    };
    const req = (isHttps ? httpsRequest : httpRequest)(
      {
        hostname: address,
        port: target.port || (isHttps ? 443 : 80),
        path: `${target.pathname}${target.search}`,
        method: "GET",
        headers: {
          host: target.host,
          "user-agent": "ChunktideReader/1.0",
          accept: "text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.5",
        },
        servername: target.hostname,
        timeout: TIMEOUT_MS,
      },
      (res) => {
        const declared = Number(res.headers["content-length"] ?? "0");
        if (declared > MAX_BYTES) {
          res.destroy();
          finish(new Error("too_large"));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            req.destroy();
            finish(new Error("too_large"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => finish(null, { status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
        res.on("error", () => finish(new Error("fetch_failed")));
      },
    );
    req.on("timeout", () => {
      req.destroy();
      finish(new Error("fetch_failed"));
    });
    req.on("error", () => finish(new Error("fetch_failed")));
    req.end();
  });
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
  const head = buffer.subarray(0, 4).toString("latin1");
  if (name.endsWith(".pdf")) {
    if (!head.startsWith("%PDF")) throw new Error("unsupported_file");
    return extractPdf(buffer);
  }
  if (name.endsWith(".docx") || name.endsWith(".pptx")) {
    if (!head.startsWith("PK")) throw new Error("unsupported_file");
    return name.endsWith(".docx") ? extractDocx(buffer) : extractPptx(buffer);
  }
  throw new Error("unsupported_file");
}

export async function extractUrl(raw: string) {
  let current: URL;
  try {
    current = new URL(raw);
  } catch {
    throw new Error("invalid_url");
  }
  for (let hop = 0; hop < 5; hop += 1) {
    const resolved = await resolvePublicAddress(current.toString());
    const url = resolved.url;
    current = url;
    const response = await safeGet(url, resolved.address);
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.location;
      if (!location || Array.isArray(location)) throw new Error("fetch_failed");
      try {
        current = new URL(location, url);
      } catch {
        throw new Error("fetch_failed");
      }
      continue;
    }
    if (response.status < 200 || response.status >= 300) throw new Error("fetch_failed");
    const typeHeader = response.headers["content-type"];
    const type = Array.isArray(typeHeader) ? typeHeader[0] : (typeHeader ?? "");
    const isPdf = type.includes("pdf") || url.pathname.toLowerCase().endsWith(".pdf");
    if (isPdf) {
      return {
        title: url.pathname.split("/").filter(Boolean).at(-1) || "Article",
        text: await extractPdf(response.body),
      };
    }
    if (!type.includes("html") && !type.includes("xml") && !type.includes("text/plain") && !type.includes("text/markdown")) {
      throw new Error("unsupported_url_content");
    }
    const html = response.body.toString("utf8");
    return { title: pageTitle(html) || "Article", text: readableText(html) };
  }
  throw new Error("fetch_failed");
}
