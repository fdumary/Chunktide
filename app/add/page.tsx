"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";
import { setCurrentReading, setProgress } from "@/lib/storage";
import type { MessageKey } from "@/lib/i18n";
import type { Lang, Level, Reading } from "@/lib/types";
import { Suspense } from "react";

const STEPS = ["readingFile", "keepingTerms", "splitting", "summarizing"] as const;

const ERROR_KEYS: Record<string, MessageKey> = {
  too_short: "errTooShort",
  too_large: "errTooLarge",
  unsupported_file: "errUnsupportedFile",
  invalid_url: "errInvalidUrl",
  fetch_failed: "errFetchFailed",
  unsupported_url_content: "errUnsupportedUrlContent",
  rate_limited: "errRateLimited",
};

function AddForm() {
  const { tr, settings } = useApp();
  const router = useRouter();
  const params = useSearchParams();
  const sample = params.get("sample") === "1";
  const [source, setSource] = useState<"paste" | "file" | "link">("paste");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState<Lang>(settings.uiLang);
  const [level, setLevel] = useState<Level>("medium");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [showOcr, setShowOcr] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);

  const canSend = useMemo(() => {
    if (sample) return true;
    if (source === "paste") return text.trim().length >= 40;
    if (source === "link") return url.trim().length > 8;
    return Boolean(file);
  }, [file, sample, source, text, url]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSend || busy) {
      if (!canSend) setError(tr("needSource"));
      return;
    }
    setBusy(true);
    setError("");
    setShowOcr(false);
    setStep(0);
    const timer = window.setInterval(() => setStep((value) => Math.min(value + 1, STEPS.length - 1)), 900);
    try {
      const form = new FormData();
      form.set("language", language);
      form.set("level", level);
      if (sample) form.set("sample", "1");
      else if (source === "paste") form.set("text", text);
      else if (source === "link") form.set("url", url);
      else if (file) form.set("file", file);
      const response = await fetch("/api/prepare", { method: "POST", body: form });
      const payload = (await response.json()) as { reading?: Reading; error?: string };
      if (!response.ok || !payload.reading) {
        const key = payload.error ? ERROR_KEYS[payload.error] : undefined;
        if (payload.error === "too_short" && source === "file" && file?.name.toLowerCase().endsWith(".pdf")) {
          setError((prev) => prev || tr("errScannedPdf"));
          setShowOcr(true);
        } else {
          setError(tr(key ?? "failed"));
        }
        setBusy(false);
        return;
      }
      setCurrentReading(payload.reading);
      setProgress(0);
      router.push("/ready");
    } catch {
      setError(tr("failed"));
      setBusy(false);
    } finally {
      window.clearInterval(timer);
    }
  }

  if (busy) {
    return (
      <>
        <Header compact />
        <main className="page stack">
          <h1>{tr("preparing")}</h1>
          <div className="progress" aria-hidden="true">
            <span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
          </div>
          <ul className="steps">
            {STEPS.map((key, index) => (
              <li key={key}>
                {tr(key)} {index < step ? "·" : index === step ? "…" : ""}
              </li>
            ))}
          </ul>
          <p className="muted">{tr("waitNote")}</p>
          <button className="secondary" type="button" onClick={() => router.push("/")}>
            {tr("leave")}
          </button>
        </main>
      </>
    );
  }

  return (
    <>
      <Header />
      <main className="page">
        <h1>{sample ? tr("sample") : tr("addText")}</h1>
        <form className="stack" onSubmit={onSubmit}>
          {sample ? <p className="lead">{tr("sampleTitle")}</p> : null}
          {!sample ? (
            <>
              <div className="tabs row">
                {(["paste", "file", "link"] as const).map((item) => (
                  <button key={item} type="button" aria-pressed={source === item} onClick={() => setSource(item)}>
                    {tr(item)}
                  </button>
                ))}
              </div>
              {source === "paste" ? (
                <textarea value={text} onChange={(event) => setText(event.target.value)} placeholder={tr("pastePlaceholder")} />
              ) : null}
              {source === "file" ? (
                <label className="card">
                  <span>{tr("fileHint")}</span>
                  <input
                    type="file"
                    accept=".pdf,.docx,.pptx,application/pdf"
                    onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                  />
                </label>
              ) : null}
              {source === "link" ? (
                <input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder={tr("urlPlaceholder")} />
              ) : null}
            </>
          ) : null}

          <fieldset className="stack" style={{ border: 0, padding: 0 }}>
            <legend>{tr("textLanguage")}</legend>
            <div className="row">
              {(["en", "de", "ru"] as const).map((item) => (
                <button key={item} className="secondary" type="button" aria-pressed={language === item} onClick={() => setLanguage(item)}>
                  {item === "en" ? "English" : item === "de" ? "Deutsch" : "Русский"}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="stack">
            <p>{tr("levelTitle")}</p>
            <div className="choice">
              {(["light", "medium", "deep"] as const).map((item) => (
                <button key={item} type="button" aria-pressed={level === item} onClick={() => setLevel(item)}>
                  <strong>{tr(item)}</strong>
                  <div className="muted">{tr(item === "light" ? "lightHint" : item === "medium" ? "mediumHint" : "deepHint")}</div>
                </button>
              ))}
            </div>
          </div>

          {error ? <p className="note">{error}</p> : null}
          {showOcr && file ? (
            <button
              className="secondary"
              type="button"
              disabled={ocrBusy}
              onClick={async () => {
                setOcrBusy(true);
                setError("");
                try {
                  const { ocrFile } = await import("@/lib/ocr");
                  const extracted = await ocrFile(file, language);
                  if (extracted.trim().length < 40) {
                    setError(tr("ocrFailed"));
                  } else {
                    setText(extracted);
                    setSource("paste");
                    setShowOcr(false);
                    setError(tr("ocrDone"));
                  }
                } catch {
                  setError(tr("ocrFailed"));
                } finally {
                  setOcrBusy(false);
                }
              }}
            >
              {ocrBusy ? tr("ocrBusy") : tr("ocrRun")}
            </button>
          ) : null}
          <button className="button" type="submit" disabled={!canSend}>
            {tr("prepare")}
          </button>
        </form>
      </main>
    </>
  );
}

export default function AddPage() {
  return (
    <Suspense fallback={<main className="page">Chunktide</main>}>
      <AddForm />
    </Suspense>
  );
}
