import { NextResponse } from "next/server";
import { prepareReading } from "@/lib/ai";
import { clipText, extractUpload, extractUrl } from "@/lib/extract";
import { shortLabel } from "@/lib/simplify";
import { SAMPLE_TEXT } from "@/lib/sample";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import type { Lang, Level } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const KNOWN_ERRORS = new Set([
  "too_large",
  "unsupported_file",
  "invalid_url",
  "fetch_failed",
  "unsupported_url_content",
  "too_short",
]);

function asLang(value: string | null): Lang {
  if (value === "de" || value === "ru") return value;
  return "en";
}

function asLevel(value: string | null): Level {
  if (value === "light" || value === "deep") return value;
  return "medium";
}

function fail(code: string, status: number) {
  return NextResponse.json({ error: code }, { status });
}

export async function POST(request: Request) {
  if (!rateLimit(`prepare-${clientIp(request.headers)}`, 12)) {
    return fail("rate_limited", 429);
  }

  try {
    const form = await request.formData();
    const language = asLang(String(form.get("language") ?? "en"));
    const level = asLevel(String(form.get("level") ?? "medium"));
    const sample = String(form.get("sample") ?? "") === "1";
    let title = String(form.get("title") ?? "").trim();
    let text = "";

    if (sample) {
      const sampleText = SAMPLE_TEXT[language];
      title = sampleText.title;
      text = sampleText.text;
    } else if (form.get("file") instanceof File && (form.get("file") as File).size > 0) {
      const file = form.get("file") as File;
      title = title || file.name.replace(/\.[^.]+$/, "");
      text = await extractUpload(file);
    } else if (String(form.get("url") ?? "").trim()) {
      const extracted = await extractUrl(String(form.get("url")));
      text = extracted.text;
      title = title || extracted.title || "Article";
    } else {
      text = clipText(String(form.get("text") ?? ""));
      const label = shortLabel(text);
      title = title || (label.length > 0 ? label : "Untitled reading");
    }

    if (text.trim().length < 40) {
      return fail("too_short", 400);
    }

    const reading = await prepareReading({ title, text, language, level });
    return NextResponse.json({ reading });
  } catch (error) {
    const code = error instanceof Error && KNOWN_ERRORS.has(error.message) ? error.message : "prepare_failed";
    if (code === "prepare_failed") {
      console.error("[prepare] failed:", error instanceof Error ? error.message : "unknown");
    }
    return fail(code, code === "too_large" ? 413 : 400);
  }
}

export async function GET() {
  return NextResponse.json({ ai: Boolean(process.env.OPENROUTER_API_KEY) });
}
