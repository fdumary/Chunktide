import { NextResponse } from "next/server";
import { coachFeedback } from "@/lib/ai";
import { localCoachFeedback } from "@/lib/simplify";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import type { Lang } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request) {
  if (!rateLimit(`coach-${clientIp(request.headers)}`, 20)) {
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
  } catch (error) {
    console.error("[coach] failed:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "coach_failed" }, { status: 400 });
  }
}
