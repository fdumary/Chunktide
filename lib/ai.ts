import { overlap, prepareLocally } from "./simplify";
import type { Block, GlossaryTerm, Lang, Level, Reading } from "./types";

type ModelBlock = {
  heading?: string;
  text?: string;
  original?: string;
  terms?: string[];
  question?: {
    prompt?: string;
    choices?: string[];
    answerIndex?: number;
    keepSentence?: string;
  };
  meaningFlag?: boolean;
};

type ModelReading = {
  title?: string;
  summary?: string;
  blocks?: ModelBlock[];
  glossary?: { term?: string; definition?: string; blockIndex?: number }[];
};

const DEFAULT_MODEL = "openrouter/free";
const TIMEOUT_MS = Number(process.env.OPENROUTER_TIMEOUT_MS || 45000);
const MAX_CONCURRENT = Math.max(1, Number(process.env.AI_MAX_CONCURRENT || 3));

let active = 0;

function apiBase() {
  return (process.env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").replace(/\/$/, "");
}

function modelName() {
  return process.env.OPENROUTER_MODEL || DEFAULT_MODEL;
}

function parseModelJson(content: string) {
  const trimmed = content.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = (fenced?.[1] ?? trimmed).trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  const slice = start >= 0 && end > start ? raw.slice(start, end + 1) : raw;
  return JSON.parse(slice) as ModelReading;
}

function asReading(model: ModelReading, fallback: Reading): Reading {
  const blocks: Block[] = (model.blocks ?? [])
    .slice(0, 40)
    .map((block, index) => {
      const original = (block.original || fallback.blocks[index]?.original || block.text || "").trim();
      const text = (block.text || original).trim();
      const choices = block.question?.choices;
      const answerIndex = block.question?.answerIndex === 1 ? 1 : 0;
      return {
        id: `b${index + 1}`,
        heading: (block.heading || fallback.blocks[index]?.heading || `Block ${index + 1}`).trim(),
        text,
        original,
        terms: (block.terms ?? []).map((term) => term.trim()).filter(Boolean).slice(0, 6),
        question: {
          prompt: block.question?.prompt || fallback.blocks[index]?.question.prompt || "Which statement matches this block?",
          choices: [
            choices?.[0] || text,
            choices?.[1] || fallback.blocks[index]?.question.choices[1] || original,
          ] as [string, string],
          answerIndex: answerIndex as 0 | 1,
          keepSentence: block.question?.keepSentence || text,
        },
        meaningFlag: Boolean(block.meaningFlag) || overlap(original, text) < 0.45,
      };
    })
    .filter((block) => block.text.length > 0);

  if (blocks.length === 0) return fallback;

  const glossary: GlossaryTerm[] = (model.glossary ?? [])
    .map((item) => {
      const index = Math.max(0, Math.min(blocks.length - 1, (item.blockIndex ?? 1) - 1));
      return {
        term: (item.term || "").trim(),
        definition: (item.definition || "").trim(),
        blockId: blocks[index]?.id ?? blocks[0].id,
      };
    })
    .filter((item) => item.term && item.definition)
    .slice(0, 20);

  return {
    ...fallback,
    title: model.title?.trim() || fallback.title,
    summary: model.summary?.trim() || fallback.summary,
    blocks,
    glossary: glossary.length ? glossary : fallback.glossary,
    preparedWith: "ai",
  };
}

async function callChat(body: Record<string, unknown>): Promise<string | null> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return null;
  if (active >= MAX_CONCURRENT) return null;
  active += 1;
  try {
    const response = await fetch(`${apiBase()}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        stream: false,
        temperature: 0.2,
        provider: { data_collection: "deny" },
        ...body,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    return payload.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  } finally {
    active -= 1;
  }
}

export async function prepareReading(input: {
  title: string;
  text: string;
  language: Lang;
  level: Level;
}): Promise<Reading> {
  const fallback = prepareLocally(input);
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return fallback;

  const languageName = input.language === "de" ? "German" : input.language === "ru" ? "Russian" : "English";
  const levelHint =
    input.level === "light"
      ? "Stay close to the original wording."
      : input.level === "deep"
        ? "Use the simplest clear wording, and keep the key terms."
        : "Use shorter sentences and keep the original order.";

  const content = await callChat({
    model: modelName(),
    max_tokens: 4000,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          "You prepare academic reading support. Return JSON only. Keep key terms. Do not diagnose or give medical advice. Do not invent citations.",
      },
      {
        role: "user",
        content: `Language: ${languageName}. Level: ${input.level}. ${levelHint}
Split the text into short blocks. For each block return heading, text, original, terms, meaningFlag, and a question with prompt, two choices, answerIndex 0 or 1, and keepSentence.
Also return title, a short summary, and glossary items with term, definition, and blockIndex starting at 1.
Text:\n${input.text.slice(0, 24000)}`,
      },
    ],
  });

  if (!content) return fallback;
  try {
    return asReading(parseModelJson(content), fallback);
  } catch {
    return fallback;
  }
}

export async function coachFeedback(block: string, paraphrase: string, language: Lang) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return null;
  const languageName = language === "de" ? "German" : language === "ru" ? "Russian" : "English";
  return callChat({
    model: modelName(),
    max_tokens: 160,
    messages: [
      {
        role: "system",
        content:
          "You are a calm reading coach. Reply in two short sentences. Point back to the block. Do not grade the reader or give medical advice.",
      },
      {
        role: "user",
        content: `Language: ${languageName}\nBlock:\n${block}\nParaphrase:\n${paraphrase}`,
      },
    ],
  });
}
