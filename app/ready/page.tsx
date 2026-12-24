"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";
import { getCurrentReading, saveToLibrary } from "@/lib/storage";
import type { Reading } from "@/lib/types";

export default function ReadyPage() {
  const { tr } = useApp();
  const router = useRouter();
  const [reading, setReading] = useState<Reading | null>(null);
  const [saved, setSaved] = useState(false);
  const [showFlags, setShowFlags] = useState(false);

  useEffect(() => {
    const current = getCurrentReading();
    if (!current) router.replace("/add");
    else setReading(current);
  }, [router]);

  if (!reading) return null;
  const flags = reading.blocks.filter((block) => block.meaningFlag);

  return (
    <>
      <Header />
      <main className="page stack">
        <h1>{reading.title}</h1>
        <p className="muted">
          {tr(reading.level)} · {reading.language.toUpperCase()} ·{" "}
          {reading.blocks.length === 1 ? tr("blockCountOne") : tr("blocksCount", { n: reading.blocks.length })}
        </p>
        <p className="muted">{reading.preparedWith === "ai" ? tr("aiPrep") : tr("localPrep")}</p>
        {reading.truncated ? <p className="muted">{tr("truncated")}</p> : null}
        <section className="card">
          <h2>{tr("inShort")}</h2>
          <p>{reading.summary}</p>
        </section>
        <div className="actions">
          <Link className="button" href="/read">
            {tr("startReading")}
          </Link>
          <button
            className="secondary"
            type="button"
            onClick={() => {
              saveToLibrary(reading, 0);
              setSaved(true);
            }}
          >
            {tr("saveLibrary")}
          </button>
          <Link href="/glossary">{tr("openGlossary")}</Link>
          <Link href="/map">{tr("openMap")}</Link>
          <Link href="/summary?u=0" target="_blank">{tr("exportPdf")}</Link>
        </div>
        {saved ? <p>{tr("saved")}</p> : null}
        <button className="secondary" type="button" onClick={() => setShowFlags((value) => !value)}>
          {tr("checkMeaning")}
        </button>
        {showFlags ? (
          <div className="card">
            {flags.length === 0 ? <p>{tr("noFlags")}</p> : <p>{tr("flagged")}</p>}
            {flags.map((block) => (
              <p key={block.id}>
                <Link href={`/read?block=${block.id}`}>{block.heading}</Link>
              </p>
            ))}
          </div>
        ) : null}
      </main>
    </>
  );
}
