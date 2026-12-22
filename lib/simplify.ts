import type { Block, GlossaryTerm, Lang, Level, Question, Reading } from "./types";

const STOP = new Set([
  "the", "and", "for", "that", "with", "this", "from", "are", "was", "were", "have", "has", "into", "than", "then", "when", "while", "about", "their", "there", "which", "what", "your", "you", "can", "may", "not", "but", "its", "a", "an", "of", "to", "in", "on", "or", "as", "by", "at", "is", "it", "be", "each", "every", "also", "more", "most", "some", "such", "only", "over", "after", "before", "because", "between", "through", "during", "without", "within", "reader", "reading", "text", "block", "blocks",
  "information", "available", "sentence", "sentences", "definition", "comfortably", "because", "another", "should", "would", "could", "their", "there", "these", "those",
  "der", "die", "das", "und", "ein", "eine", "einer", "mit", "für", "von", "den", "dem", "des", "ist", "sind", "auf", "als", "auch", "oder", "nicht", "sich", "dass", "wie", "bei", "aus", "zum", "zur", "im", "ein",
  "и", "в", "во", "не", "на", "что", "он", "она", "они", "как", "это", "для", "по", "из", "от", "к", "же", "бы", "то", "все", "или", "при", "так", "его", "ее", "их",
]);

function sentences(text: string) {
  return text
    .split(/(?<=[.!?。])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function words(text: string) {
  return text.toLowerCase().match(/[\p{L}\p{N}-]+/gu) ?? [];
}

function contentWords(text: string) {
  return words(text).filter((word) => word.length > 3 && !STOP.has(word));
}

const TRAIL = new Set(["a", "an", "the", "of", "to", "for", "and", "or", "while", "with", "in", "on", "at", "by", "from", "as", "before", "after", "than", "then", "into", "about", "because", "der", "die", "das", "ein", "eine", "und", "oder", "mit", "von", "zu", "im"]);

export function shortLabel(text: string, limit = 160) {
  const first = (sentences(text)[0] ?? text).replace(/[.!?]+$/, "").trim();
  if (first.length > 0 && first.length <= limit) return first;
  const parts = first.split(/\s+/).filter(Boolean);
  const kept: string[] = [];
  for (const part of parts) {
    const next = [...kept, part].join(" ");
    if (next.length > limit && kept.length >= 4) break;
    kept.push(part);
  }
  while (kept.length > 4 && TRAIL.has(kept[kept.length - 1].toLowerCase())) kept.pop();
  return kept.join(" ");
}

function headingFrom(text: string, language: Lang) {
  const label = shortLabel(text);
  if (label.length > 8) return label;
  if (language === "de") return "Abschnitt";
  if (language === "ru") return "Блок";
  return "Section";
}

function shorten(sentence: string, level: Level) {
  let next = sentence.replace(/\s+/g, " ").trim();
  if (level === "light") return next;
  next = next
    .replace(/\b(in order to)\b/gi, "to")
    .replace(/\b(due to the fact that)\b/gi, "because")
    .replace(/\b(it is important to note that)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (level === "medium") return next;
  const pieces = next.split(/,\s+(which|who|that|wobei|welche|который|которая)\s+/i);
  return pieces[0]?.trim() || next;
}

function splitBlocks(text: string, level: Level) {
  const limit = level === "deep" ? 55 : level === "medium" ? 80 : 110;
  const paragraphs = text.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  const source = paragraphs.length ? paragraphs : [text];
  const blocks: string[] = [];
  for (const paragraph of source) {
    const count = words(paragraph).length;
    if (count <= limit) {
      blocks.push(paragraph);
      continue;
    }
    let current: string[] = [];
    let size = 0;
    for (const sentence of sentences(paragraph)) {
      const sentenceSize = words(sentence).length;
      if (size + sentenceSize > limit && current.length) {
        blocks.push(current.join(" "));
        current = [];
        size = 0;
      }
      current.push(sentence);
      size += sentenceSize;
    }
    if (current.length) blocks.push(current.join(" "));
  }
  if (blocks.length === 1) {
    const only = sentences(blocks[0]);
    if (only.length > 1) {
      const size = level === "light" ? 2 : 1;
      const split: string[] = [];
      for (let index = 0; index < only.length; index += size) {
        split.push(only.slice(index, index + size).join(" "));
      }
      return split.slice(0, 40);
    }
  }
  return blocks.slice(0, 40);
}

export function overlap(a: string, b: string) {
  const left = new Set(contentWords(a));
  const right = contentWords(b);
  if (left.size === 0 || right.length === 0) return 1;
  const shared = right.filter((word) => left.has(word)).length;
  return shared / Math.max(right.length, 1);
}

function pickTerms(text: string) {
  const tokens = words(text);
  const phrases = new Map<string, number>();
  for (let index = 0; index < tokens.length - 1; index += 1) {
    const left = tokens[index];
    const right = tokens[index + 1];
    if (STOP.has(left) || STOP.has(right) || left.length < 4 || right.length < 4) continue;
    const phrase = `${left} ${right}`;
    phrases.set(phrase, (phrases.get(phrase) ?? 0) + 1);
  }
  const rankedPhrases = [...phrases.entries()]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([phrase]) => phrase);

  const counts = new Map<string, number>();
  for (const word of contentWords(text)) {
    if (word.length < 6) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const repeated = [...counts.entries()]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1])
    .map(([word]) => word);

  const fallbackWords = [...counts.entries()]
    .filter(([word]) => word.length >= 8)
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .map(([word]) => word);
  const unique: string[] = [];
  for (const term of [...rankedPhrases, ...repeated, ...fallbackWords]) {
    const key = term.toLowerCase();
    if (unique.some((item) => item.toLowerCase() === key)) continue;
    if (unique.some((item) => item.toLowerCase().includes(key) || key.includes(item.toLowerCase()))) continue;
    unique.push(term);
    if (unique.length >= 8) break;
  }
  return unique;
}

function definitionFor(term: string, source: string, language: Lang) {
  const sentence = sentences(source).find((item) => item.toLowerCase().includes(term.toLowerCase()));
  if (sentence) {
    if (language === "de") return `Im Text: ${sentence}`;
    if (language === "ru") return `В тексте: ${sentence}`;
    return `In this text: ${sentence}`;
  }
  if (language === "de") return `Ein Begriff aus diesem Text: ${term}.`;
  if (language === "ru") return `Термин из этого текста: ${term}.`;
  return `A term kept from this text: ${term}.`;
}

function questionFor(blockText: string, otherText: string, language: Lang): Question {
  const keep = sentences(blockText)[0] ?? blockText;
  const distractorSource = sentences(otherText)[0] ?? otherText;
  const distractor =
    distractorSource && distractorSource !== keep
      ? distractorSource
      : language === "de"
        ? "Der Abschnitt sagt, dass jede Einzelheit gleichzeitig behalten werden muss."
        : language === "ru"
          ? "Блок говорит, что нужно удерживать каждую деталь сразу."
          : "The block says every detail has to be held at the same time.";
  const prompt =
    language === "de"
      ? "Welche Aussage passt zu diesem Abschnitt?"
      : language === "ru"
        ? "Какое утверждение подходит к этому блоку?"
        : "Which statement matches this block?";
  const swap = keep.length % 2 === 0;
  return {
    prompt,
    choices: swap ? [distractor, keep] : [keep, distractor],
    answerIndex: swap ? 1 : 0,
    keepSentence: keep,
  };
}

export function prepareLocally(input: {
  title: string;
  text: string;
  language: Lang;
  level: Level;
}): Reading {
  const chunks = splitBlocks(input.text, input.level);
  const documentTerms = pickTerms(input.text);
  const glossary: GlossaryTerm[] = [];
  const blocks: Block[] = chunks.map((original, index) => {
    const prepared = sentences(original)
      .map((sentence) => shorten(sentence, input.level))
      .join(" ");
    const terms = documentTerms.filter((term) => original.toLowerCase().includes(term.toLowerCase())).slice(0, 4);
    const id = `b${index + 1}`;
    for (const term of documentTerms) {
      if (glossary.some((item) => item.term.toLowerCase() === term.toLowerCase())) continue;
      const blockId = chunks.findIndex((chunk) => chunk.toLowerCase().includes(term.toLowerCase()));
      glossary.push({
        term,
        definition: definitionFor(term, input.text, input.language),
        blockId: `b${(blockId >= 0 ? blockId : index) + 1}`,
      });
    }
    const other = chunks[(index + 1) % chunks.length] ?? original;
    return {
      id,
      heading: headingFrom(original, input.language),
      text: prepared,
      original,
      terms,
      question: questionFor(prepared, other, input.language),
      meaningFlag: overlap(original, prepared) < 0.45,
    };
  });

  const summarySentences = blocks.slice(0, 3).map((block) => sentences(block.text)[0] ?? block.text);
  return {
    id: crypto.randomUUID(),
    title: input.title,
    language: input.language,
    level: input.level,
    summary: summarySentences.join(" "),
    blocks,
    glossary: glossary.slice(0, 16),
    preparedWith: "local",
    createdAt: new Date().toISOString(),
  };
}

export function localCoachFeedback(block: string, paraphrase: string, language: Lang) {
  const said = paraphrase.trim();
  if (said.length < 12) {
    if (language === "de") return "Schreib einen kurzen Satz dazu, was der Abschnitt sagt.";
    if (language === "ru") return "Напишите короткое предложение о том, что говорит этот блок.";
    return "Write one short sentence about what this block says.";
  }
  const shared = contentWords(block).filter((word) => said.toLowerCase().includes(word));
  const keep = sentences(block)[0] ?? block;
  if (shared.length >= 2) {
    if (language === "de") return `Du hast Begriffe aus dem Abschnitt genannt. Der Satz zum Behalten: ${keep}`;
    if (language === "ru") return `Вы назвали слова из блока. Предложение, которое стоит сохранить: ${keep}`;
    return `You used words from this block. The sentence to keep: ${keep}`;
  }
  if (language === "de") return `Vergleiche deine Formulierung mit diesem Satz: ${keep}`;
  if (language === "ru") return `Сравните свою формулировку с этим предложением: ${keep}`;
  return `Compare your wording with this sentence: ${keep}`;
}
