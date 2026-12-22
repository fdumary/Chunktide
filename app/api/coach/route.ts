import { NextResponse } from "next/server";
import { coachFeedback } from "@/lib/ai";
import { localCoachFeedback } from "@/lib/simplify";
import type { Lang } from "@/lib/types";

export const runtime = "nodejs";

const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((time) => now - time < 10 * 60 * 1000);
  if (recent.length >= 20) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  try {
    const body = (await request.json()) as { block?: string; paraphrase?: string; language?: Lang };
    const block = String(body.block ?? "").slice(0, 4000);
    const paraphrase = String(body.paraphrase ?? "").slice(0, 1000);
    const language: Lang = body.language === "de" || body.language === "ru" ? body.language : "en";
    if (!block || !paraphrase.trim()) {
      return NextResponse.json({ error: "missing" }, { status: 400 });
    }
    const ai = await coachFeedback(block, paraphrase, language);
    return NextResponse.json({ feedback: ai || localCoachFeedback(block, paraphrase, language) });
  } catch {
    return NextResponse.json({ error: "coach_failed" }, { status: 400 });
  }
}
