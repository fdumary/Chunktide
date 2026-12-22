"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";
import { getCurrentReading, getProgress, saveToLibrary, setProgress } from "@/lib/storage";
import type { Reading } from "@/lib/types";

export default function DonePage() {
  const { tr } = useApp();
  const [reading, setReading] = useState<Reading | null>(null);
  const [index, setIndex] = useState(0);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setReading(getCurrentReading());
    setIndex(getProgress());
  }, []);

  if (!reading) {
    return (
      <>
        <Header />
        <main className="page">
          <Link href="/add">{tr("addText")}</Link>
        </main>
      </>
    );
  }

  const finished = index >= reading.blocks.length - 1;

  return (
    <>
      <Header />
      <main className="page stack">
        <h1>{finished ? tr("endTitle") : tr("stopTitle", { n: index + 1, total: reading.blocks.length })}</h1>
        <p>{reading.title}</p>
        <p className="muted">
          {reading.blocks.length === 1 ? tr("blockCountOne") : tr("blocksCount", { n: reading.blocks.length })}
        </p>
        <button
          className="button"
          type="button"
          onClick={() => {
            saveToLibrary(reading, index, finished);
            setSaved(true);
          }}
        >
          {tr("saveLibrary")}
        </button>
        {saved ? <p>{tr("saved")}</p> : <p className="muted">{tr("unsaved")}</p>}
        <Link
          href="/read"
          onClick={() => {
            setProgress(0);
          }}
        >
          {tr("readAgain")}
        </Link>
        <Link href="/add">{tr("startAnother")}</Link>
        <Link href="/glossary">{tr("openGlossary")}</Link>
      </main>
    </>
  );
}
