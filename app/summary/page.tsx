"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";
import { getCurrentReading, getProgress } from "@/lib/storage";
import type { Reading } from "@/lib/types";

function SummaryView() {
  const { tr } = useApp();
  const params = useSearchParams();
  const [reading, setReading] = useState<Reading | null>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const current = getCurrentReading();
    if (!current) return;
    setReading(current);
    const requested = Number(params.get("u"));
    const fallback = getProgress();
    setIndex(Math.max(0, Math.min(current.blocks.length - 1, Number.isFinite(requested) && params.get("u") !== null ? requested : fallback)));
  }, [params]);

  if (!reading) {
    return (
      <main className="page">
        <Link href="/add">{tr("addText")}</Link>
      </main>
    );
  }

  const blocks = reading.blocks.slice(0, index + 1);

  return (
    <>
      <Header compact />
      <main className="page stack">
        <div className="row no-print">
          <button className="button" type="button" onClick={() => window.print()}>
            {tr("savePdf")}
          </button>
          <Link href="/read">{tr("mapBack")}</Link>
        </div>
        <h1>{reading.title}</h1>
        <p className="muted">
          {tr(reading.level)} · {reading.language.toUpperCase()} · {tr("summaryLead")}
        </p>
        <section className="card">
          <h2>{tr("summaryTitle")}</h2>
          <p>{reading.summary}</p>
        </section>
        {blocks.map((block, blockIndex) => (
          <section key={block.id} className="stack">
            <h2>
              {blockIndex + 1}. {block.heading}
            </h2>
            <p className="block-text">{block.text}</p>
            {block.terms.length ? <p className="muted">{block.terms.join(" · ")}</p> : null}
          </section>
        ))}
      </main>
    </>
  );
}

export default function SummaryPage() {
  return (
    <Suspense fallback={<main className="page">Chunktide</main>}>
      <SummaryView />
    </Suspense>
  );
}
