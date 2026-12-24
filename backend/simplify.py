import re
import uuid
from datetime import datetime, timezone

STOP = {
    "the", "and", "for", "that", "with", "this", "from", "are", "was", "were", "have", "has", "into", "than", "then", "when", "while", "about", "their", "there", "which", "what", "your", "you", "can", "may", "not", "but", "its", "a", "an", "of", "to", "in", "on", "or", "as", "by", "at", "is", "it", "be", "each", "every", "also", "more", "most", "some", "such", "only", "over", "after", "before", "because", "between", "through", "during", "without", "within", "reader", "reading", "text", "block", "blocks",
    "information", "available", "sentence", "sentences", "definition", "comfortably", "because", "another", "should", "would", "could", "their", "there", "these", "those",
    "der", "die", "das", "und", "ein", "eine", "einer", "mit", "für", "von", "den", "dem", "des", "ist", "sind", "auf", "als", "auch", "oder", "nicht", "sich", "dass", "wie", "bei", "aus", "zum", "zur", "im", "ein",
    "и", "в", "во", "не", "на", "что", "он", "она", "они", "как", "это", "для", "по", "из", "от", "к", "же", "бы", "то", "все", "или", "при", "так", "его", "ее", "их",
}

TRAIL = {"a", "an", "the", "of", "to", "for", "and", "or", "while", "with", "in", "on", "at", "by", "from", "as", "before", "after", "than", "then", "into", "about", "because", "der", "die", "das", "ein", "eine", "und", "oder", "mit", "von", "zu", "im"}


def sentences(text: str) -> list[str]:
    return [part.strip() for part in re.split(r"(?<=[.!?。])\s+", text) if part.strip()]


def words(text: str) -> list[str]:
    return re.findall(r"[\w-]+", text.lower(), flags=re.UNICODE)


def content_words(text: str) -> list[str]:
    return [word for word in words(text) if len(word) > 3 and word not in STOP]


def short_label(text: str, limit: int = 160) -> str:
    first = re.sub(r"[.!?]+$", "", sentences(text)[0] if sentences(text) else text).strip()
    if first and len(first) <= limit:
        return first
    parts = [part for part in first.split() if part]
    kept: list[str] = []
    for part in parts:
        nxt = " ".join([*kept, part])
        if len(nxt) > limit and len(kept) >= 4:
            break
        kept.append(part)
    while len(kept) > 4 and kept[-1].lower() in TRAIL:
        kept.pop()
    return " ".join(kept)


def heading_from(text: str, language: str) -> str:
    label = short_label(text)
    if len(label) > 8:
        return label
    if language == "de":
        return "Abschnitt"
    if language == "ru":
        return "Блок"
    return "Section"


def shorten(sentence: str, level: str) -> str:
    nxt = re.sub(r"\s+", " ", sentence).strip()
    if level == "light":
        return nxt
    nxt = re.sub(r"\b(in order to)\b", "to", nxt, flags=re.I)
    nxt = re.sub(r"\b(due to the fact that)\b", "because", nxt, flags=re.I)
    nxt = re.sub(r"\b(it is important to note that)\b", "", nxt, flags=re.I)
    nxt = re.sub(r"\s{2,}", " ", nxt).strip()
    if level == "medium":
        return nxt
    pieces = re.split(r",\s+(which|who|that|wobei|welche|который|которая)\s+", nxt, flags=re.I)
    return (pieces[0] or nxt).strip() or nxt


def split_blocks(text: str, level: str) -> list[str]:
    limit = 55 if level == "deep" else 80 if level == "medium" else 110
    paragraphs = [part.strip() for part in re.split(r"\n{2,}", text) if part.strip()]
    source = paragraphs or [text]
    blocks: list[str] = []
    for paragraph in source:
        count = len(words(paragraph))
        if count <= limit:
            blocks.append(paragraph)
            continue
        current: list[str] = []
        size = 0
        for sentence in sentences(paragraph):
            sentence_size = len(words(sentence))
            if size + sentence_size > limit and current:
                blocks.append(" ".join(current))
                current = []
                size = 0
            current.append(sentence)
            size += sentence_size
        if current:
            blocks.append(" ".join(current))
    if len(blocks) == 1:
        only = sentences(blocks[0])
        if len(only) > 1:
            size = 2 if level == "light" else 1
            split = [" ".join(only[index:index + size]) for index in range(0, len(only), size)]
            return split[:40]
    return blocks[:40]


def overlap(left_text: str, right_text: str) -> float:
    left = set(content_words(left_text))
    right = content_words(right_text)
    if not left or not right:
        return 1
    shared = sum(1 for word in right if word in left)
    return shared / max(len(right), 1)


def pick_terms(text: str) -> list[str]:
    tokens = words(text)
    phrases: dict[str, int] = {}
    for index in range(len(tokens) - 1):
        left = tokens[index]
        right = tokens[index + 1]
        if left in STOP or right in STOP or len(left) < 4 or len(right) < 4:
            continue
        phrase = f"{left} {right}"
        phrases[phrase] = phrases.get(phrase, 0) + 1
    ranked = [phrase for phrase, count in sorted(phrases.items(), key=lambda item: (-item[1], -len(item[0]))) if count > 1]

    counts: dict[str, int] = {}
    for word in content_words(text):
        if len(word) < 6:
            continue
        counts[word] = counts.get(word, 0) + 1
    repeated = [word for word, count in sorted(counts.items(), key=lambda item: -item[1]) if count > 1]
    fallback = [word for word, _count in sorted(((word, count) for word, count in counts.items() if len(word) >= 8), key=lambda item: (-item[1], -len(item[0])))]

    unique: list[str] = []
    for term in [*ranked, *repeated, *fallback]:
        key = term.lower()
        if any(item.lower() == key for item in unique):
            continue
        if any(key in item.lower() or item.lower() in key for item in unique):
            continue
        unique.append(term)
        if len(unique) >= 8:
            break
    return unique


def definition_for(term: str, source: str, language: str) -> str:
    sentence = next((item for item in sentences(source) if term.lower() in item.lower()), "")
    if sentence:
        if language == "de":
            return f"Im Text: {sentence}"
        if language == "ru":
            return f"В тексте: {sentence}"
        return f"In this text: {sentence}"
    if language == "de":
        return f"Ein Begriff aus diesem Text: {term}."
    if language == "ru":
        return f"Термин из этого текста: {term}."
    return f"A term kept from this text: {term}."


def question_for(block_text: str, other_text: str, language: str) -> dict:
    keep = sentences(block_text)[0] if sentences(block_text) else block_text
    distractor_source = sentences(other_text)[0] if sentences(other_text) else other_text
    if distractor_source and distractor_source != keep:
        distractor = distractor_source
    elif language == "de":
        distractor = "Der Abschnitt sagt, dass jede Einzelheit gleichzeitig behalten werden muss."
    elif language == "ru":
        distractor = "Блок говорит, что нужно удерживать каждую деталь сразу."
    else:
        distractor = "The block says every detail has to be held at the same time."
    if language == "de":
        prompt = "Welche Aussage passt zu diesem Abschnitt?"
    elif language == "ru":
        prompt = "Какое утверждение подходит к этому блоку?"
    else:
        prompt = "Which statement matches this block?"
    swap = len(keep) % 2 == 0
    return {
        "prompt": prompt,
        "choices": [distractor, keep] if swap else [keep, distractor],
        "answerIndex": 1 if swap else 0,
        "keepSentence": keep,
    }


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def prepare_locally(title: str, text: str, language: str, level: str) -> dict:
    chunks = split_blocks(text, level)
    document_terms = pick_terms(text)
    glossary = []
    blocks = []
    for index, original in enumerate(chunks):
        prepared = " ".join(shorten(sentence, level) for sentence in sentences(original))
        terms = [term for term in document_terms if term.lower() in original.lower()][:4]
        for term in document_terms:
            if any(item["term"].lower() == term.lower() for item in glossary):
                continue
            block_id = next((i for i, chunk in enumerate(chunks) if term.lower() in chunk.lower()), index)
            glossary.append({
                "term": term,
                "definition": definition_for(term, text, language),
                "blockId": f"b{block_id + 1}",
            })
        other = chunks[(index + 1) % len(chunks)] if chunks else original
        blocks.append({
            "id": f"b{index + 1}",
            "heading": heading_from(original, language),
            "text": prepared,
            "original": original,
            "terms": terms,
            "question": question_for(prepared, other, language),
            "meaningFlag": overlap(original, prepared) < 0.45,
        })
    summary = " ".join((sentences(block["text"])[0] if sentences(block["text"]) else block["text"]) for block in blocks[:3])
    return {
        "id": str(uuid.uuid4()),
        "title": title,
        "language": language,
        "level": level,
        "summary": summary,
        "blocks": blocks,
        "glossary": glossary[:16],
        "preparedWith": "local",
        "createdAt": now_iso(),
    }


def local_coach_feedback(block: str, paraphrase: str, language: str) -> str:
    said = paraphrase.strip()
    if len(said) < 12:
        if language == "de":
            return "Schreib einen kurzen Satz dazu, was der Abschnitt sagt."
        if language == "ru":
            return "Напишите короткое предложение о том, что говорит этот блок."
        return "Write one short sentence about what this block says."
    shared = [word for word in content_words(block) if word in said.lower()]
    keep = sentences(block)[0] if sentences(block) else block
    if len(shared) >= 2:
        if language == "de":
            return f"Du hast Begriffe aus dem Abschnitt genannt. Der Satz zum Behalten: {keep}"
        if language == "ru":
            return f"Вы назвали слова из блока. Предложение, которое стоит сохранить: {keep}"
        return f"You used words from this block. The sentence to keep: {keep}"
    if language == "de":
        return f"Vergleiche deine Formulierung mit diesem Satz: {keep}"
    if language == "ru":
        return f"Сравните свою формулировку с этим предложением: {keep}"
    return f"Compare your wording with this sentence: {keep}"
