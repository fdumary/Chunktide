"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";
import { getCurrentReading, getProgress, saveToLibrary, setProgress } from "@/lib/storage";
import { finishSession, markBlock, markCheck, startSession } from "@/lib/pilot";
import type { Reading } from "@/lib/types";

function markTerms(text: string, terms: string[]) {
  if (!terms.length) return [text];
  const escaped = terms
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(${escaped.join("|")})`, "gi");
  return text.split(pattern);
}

function ReadView() {
  const { tr, settings, update } = useApp();
  const router = useRouter();
  const params = useSearchParams();
  const [reading, setReading] = useState<Reading | null>(null);
  const [index, setIndex] = useState(0);
  const [tools, setTools] = useState(false);
  const [phase, setPhase] = useState<"read" | "check" | "result">("read");
  const [choice, setChoice] = useState<number | null>(null);
  const [matched, setMatched] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [definition, setDefinition] = useState("");
  const [hoverDefinition, setHoverDefinition] = useState("");
  const [prior, setPrior] = useState("");
  const [priorDone, setPriorDone] = useState(false);
  const [paraphrase, setParaphrase] = useState("");
  const [feedback, setFeedback] = useState("");
  const [coachBusy, setCoachBusy] = useState(false);
  const [breakOpen, setBreakOpen] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const sessionRef = useRef<string | null>(null);

  useEffect(() => {
    const current = getCurrentReading();
    if (!current) {
      router.replace("/add");
      return;
    }
    setReading(current);
    const requested = params.get("block");
    const found = requested ? current.blocks.findIndex((block) => block.id === requested) : -1;
    const start = Math.max(0, Math.min(current.blocks.length - 1, found >= 0 ? found : getProgress()));
    setIndex(start);
    sessionRef.current = startSession(current, start);
  }, [params, router]);

  const block = reading?.blocks[index];

  useEffect(() => {
    setPhase("read");
    setChoice(null);
    setShowOriginal(false);
    setDefinition("");
    setHoverDefinition("");
    setPrior("");
    setPriorDone(false);
    setParaphrase("");
    setFeedback("");
    setBreakOpen(false);
    window.speechSynthesis?.cancel();
    setSpeaking(false);
    if (reading) {
      setProgress(index);
      if (sessionRef.current) markBlock(sessionRef.current, index);
    }
  }, [index, reading]);

  useEffect(() => {
    if (!settings.timer || phase !== "read") return;
    const timer = window.setTimeout(() => setBreakOpen(true), 90000);
    return () => window.clearTimeout(timer);
  }, [index, phase, settings.timer]);

  const parts = useMemo(() => (block ? markTerms(showOriginal ? block.original : block.text, block.terms) : []), [block, showOriginal]);

  if (!reading || !block) return null;

  function goNext() {
    if (!reading) return;
    if (index >= reading.blocks.length - 1) {
      if (sessionRef.current) finishSession(sessionRef.current);
      router.push("/done");
      return;
    }
    setIndex((value) => value + 1);
  }

  function download(filename: string, content: string) {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <>
      <Header compact />
      <main
        className="page reading"
        style={{ ["--read-size" as string]: `${settings.fontSize}px`, ["--read-line" as string]: String(settings.lineHeight) }}
      >
        <div className="row" style={{ justifyContent: "space-between" }}>
          <p>{tr("blockOf", { n: index + 1, total: reading.blocks.length })}</p>
          <button className="secondary" type="button" onClick={() => setTools(true)}>
            {tr("tools")}
          </button>
        </div>
        <div className="progress" aria-hidden="true">
          <span style={{ width: `${((index + 1) / reading.blocks.length) * 100}%` }} />
        </div>

        {phase === "read" ? (
          <article className="stack" style={{ marginTop: 24 }}>
            {settings.coach && !priorDone ? (
              <section className="card stack">
                <label>
                  {tr("coachPrompt")}
                  <textarea value={prior} onChange={(event) => setPrior(event.target.value)} />
                </label>
                <button className="secondary" type="button" onClick={() => setPriorDone(true)}>
                  {tr("skip")}
                </button>
              </section>
            ) : null}
            <h1>{block.heading}</h1>
            <p className="block-text">
              {parts.map((part, partIndex) => {
                const term = reading.glossary.find((item) => item.term.toLowerCase() === part.toLowerCase());
                if (!term) return <span key={`${part}-${partIndex}`}>{part}</span>;
                return (
                  <button
                    key={`${part}-${partIndex}`}
                    className="term"
                    type="button"
                    style={{ background: "none", padding: 0, color: "inherit", font: "inherit" }}
                    title={term.definition}
                    onMouseEnter={() => setHoverDefinition(term.definition)}
                    onMouseLeave={() => setHoverDefinition("")}
                    onClick={() => setDefinition(term.definition)}
                  >
                    {part}
                  </button>
                );
              })}
            </p>
            {hoverDefinition && hoverDefinition !== definition ? <p className="card">{hoverDefinition}</p> : null}
            {definition ? <p className="card">{definition}</p> : null}
            {breakOpen ? (
              <section className="card stack">
                <p>{tr("breakTitle")}</p>
                <button className="button" type="button" onClick={() => setBreakOpen(false)}>
                  {tr("keepReading")}
                </button>
              </section>
            ) : null}
            <div className="row" style={{ justifyContent: "space-between" }}>
              <button className="secondary" type="button" disabled={index === 0} onClick={() => setIndex((value) => value - 1)}>
                {tr("back")}
              </button>
              <button className="button" type="button" onClick={() => setPhase("check")}>
                {tr("next")}
              </button>
            </div>
          </article>
        ) : null}

        {phase === "check" ? (
          <section className="stack" style={{ marginTop: 24 }}>
            <h1>{tr("checkTitle")}</h1>
            <p>{block.question.prompt}</p>
            {block.question.choices.map((item, choiceIndex) => (
              <button
                key={item}
                className="card"
                type="button"
                aria-pressed={choice === choiceIndex}
                onClick={() => setChoice(choiceIndex)}
                style={{ textAlign: "left" }}
              >
                {item}
              </button>
            ))}
            <div className="row">
              <button
                className="button"
                type="button"
                disabled={choice === null}
                onClick={() => {
                  const correct = choice === block.question.answerIndex;
                  setMatched(correct);
                  if (sessionRef.current) markCheck(sessionRef.current, correct);
                  setPhase("result");
                }}
              >
                {tr("check")}
              </button>
              <button className="secondary" type="button" onClick={goNext}>
                {tr("skipCheck")}
              </button>
            </div>
          </section>
        ) : null}

        {phase === "result" ? (
          <section className="stack" style={{ marginTop: 24 }}>
            <p>{matched ? tr("matched") : tr("missed")}</p>
            {!matched ? <p className="card">{block.question.keepSentence}</p> : null}
            {settings.coach ? (
              <div className="stack">
                <label>
                  {tr("paraphrase")}
                  <textarea value={paraphrase} onChange={(event) => setParaphrase(event.target.value)} />
                </label>
                <button
                  className="secondary"
                  type="button"
                  disabled={coachBusy || paraphrase.trim().length < 2}
                  onClick={async () => {
                    setCoachBusy(true);
                    setFeedback("");
                    try {
                      const response = await fetch("/api/coach", {
                        method: "POST",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({ block: block.text, paraphrase, language: reading.language }),
                      });
                      const payload = (await response.json()) as { feedback?: string; error?: string };
                      if (response.status === 429) setFeedback(tr("errRateLimited"));
                      else if (!response.ok || !payload.feedback) setFeedback(tr("failed"));
                      else setFeedback(payload.feedback);
                    } catch {
                      setFeedback(tr("failed"));
                    } finally {
                      setCoachBusy(false);
                    }
                  }}
                >
                  {coachBusy ? tr("syncBusy") : tr("sendParaphrase")}
                </button>
                {feedback ? <p className="card">{feedback}</p> : null}
              </div>
            ) : null}
            <div className="row">
              {!matched ? (
                <button className="secondary" type="button" onClick={() => setPhase("check")}>
                  {tr("tryCheck")}
                </button>
              ) : null}
              <button className="button" type="button" onClick={goNext}>
                {tr("continueNext")}
              </button>
            </div>
          </section>
        ) : null}
      </main>

      {tools ? (
        <>
          <div className="overlay" onClick={() => setTools(false)} />
          <aside className="drawer stack">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <strong>{tr("tools")}</strong>
              <button className="secondary" type="button" onClick={() => setTools(false)}>
                {tr("close")}
              </button>
            </div>
            <section className="stack">
              <strong>{tr("comfort")}</strong>
              <label>
                {tr("textSize")}
                <input type="range" min={16} max={28} value={settings.fontSize} onChange={(event) => update({ fontSize: Number(event.target.value) })} />
              </label>
              <label>
                {tr("spacing")}
                <input
                  type="range"
                  min={1.4}
                  max={2.2}
                  step={0.1}
                  value={settings.lineHeight}
                  onChange={(event) => update({ lineHeight: Number(event.target.value) })}
                />
              </label>
            </section>
            <button className="secondary" type="button" onClick={() => setShowOriginal((value) => !value)}>
              {showOriginal ? tr("useSimple") : tr("original")}
            </button>
            <section className="card">
              <strong>{tr("meaning")}</strong>
              <p>{block.meaningFlag ? tr("meaningShift") : tr("meaningOk")}</p>
              <p>{block.original}</p>
            </section>
            <section className="card stack">
              <strong>{tr("ideaMap")}</strong>
              <p className="muted">{tr("mapLead")}</p>
              <Link href="/map">{tr("openMap")}</Link>
              {reading.glossary.map((item) => (
                <button key={item.term} className="secondary" type="button" onClick={() => setDefinition(`${item.term}: ${item.definition}`)}>
                  {item.term}
                </button>
              ))}
            </section>
            {settings.listen ? (
              <div className="row">
                <button
                  className="secondary"
                  type="button"
                  onClick={() => {
                    const utterance = new SpeechSynthesisUtterance(block.text);
                    utterance.lang = reading.language === "de" ? "de-DE" : reading.language === "ru" ? "ru-RU" : "en-US";
                    utterance.onend = () => setSpeaking(false);
                    window.speechSynthesis.cancel();
                    window.speechSynthesis.speak(utterance);
                    setSpeaking(true);
                  }}
                >
                  {tr("listen")}
                </button>
                {speaking ? (
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => {
                      window.speechSynthesis.cancel();
                      setSpeaking(false);
                    }}
                  >
                    {tr("stop")}
                  </button>
                ) : null}
              </div>
            ) : null}
            <button
              className="secondary"
              type="button"
              onClick={() =>
                download(
                  "chunktide-glossary.txt",
                  reading.glossary.map((item) => `${item.term}\t${item.definition}`).join("\n"),
                )
              }
            >
              {tr("exportAnki")}
            </button>
            <button
              className="secondary"
              type="button"
              onClick={() =>
                download(
                  "chunktide-summary.txt",
                  `${reading.title}\n\n${reading.summary}\n\n${reading.blocks
                    .slice(0, index + 1)
                    .map((item) => `${item.heading}\n${item.text}`)
                    .join("\n\n")}`,
                )
              }
            >
              {tr("exportSummary")}
            </button>
            <Link className="button secondary" href={`/summary?u=${index}`} target="_blank">
              {tr("exportPdf")}
            </Link>
            <button className="secondary" type="button" onClick={() => saveToLibrary(reading, index)}>
              {tr("saveLibrary")}
            </button>
            <Link href="/glossary">{tr("openGlossary")}</Link>
          </aside>
        </>
      ) : null}
    </>
  );
}

export default function ReadPage() {
  return (
    <Suspense fallback={<main className="page">Chunktide</main>}>
      <ReadView />
    </Suspense>
  );
}
