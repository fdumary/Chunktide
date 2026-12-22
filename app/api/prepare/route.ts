import { NextResponse } from "next/server";
import { prepareReading } from "@/lib/ai";
import { clipText, extractUpload, extractUrl } from "@/lib/extract";
import { shortLabel } from "@/lib/simplify";
import { SAMPLE_TEXT } from "@/lib/sample";
import type { Lang, Level } from "@/lib/types";

export const runtime = "nodejs";

const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((time) => now - time < 10 * 60 * 1000);
  if (recent.length >= 12) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

function asLang(value: string | null): Lang {
  if (value === "de" || value === "ru") return value;
  return "en";
}

function asLevel(value: string | null): Level {
  if (value === "light" || value === "deep") return value;
  return "medium";
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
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
      return NextResponse.json({ error: "too_short" }, { status: 400 });
    }

    const reading = await prepareReading({ title, text, language, level });
    return NextResponse.json({ reading });
  } catch {
    return NextResponse.json({ error: "prepare_failed" }, { status: 400 });
  }
}

export async function GET() {
  return NextResponse.json({ ai: Boolean(process.env.OPENROUTER_API_KEY) });
}
