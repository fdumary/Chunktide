"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";
import { deleteFromLibrary, loadLibrary, setCurrentReading, setProgress } from "@/lib/storage";
import type { SavedReading } from "@/lib/types";

export default function LibraryPage() {
  const { tr } = useApp();
  const [items, setItems] = useState<SavedReading[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    const refresh = () => setItems(loadLibrary());
    refresh();
    window.addEventListener("chunktide:synced", refresh);
    return () => window.removeEventListener("chunktide:synced", refresh);
  }, []);

  return (
    <>
      <Header />
      <main className="page stack">
        <h1>{tr("library")}</h1>
        <p className="muted">{tr("libraryLead")}</p>
        {items.length === 0 ? <p>{tr("libraryEmpty")}</p> : null}
        {items.map((item) => {
          const done = item.finished;
          return (
            <article className="card stack" key={item.reading.id}>
              <h2>{item.reading.title}</h2>
              <p className="muted">
                {tr(item.reading.level)} · {item.reading.language.toUpperCase()} ·{" "}
                {done ? tr("finished") : tr("blockOf", { n: item.blockIndex + 1, total: item.reading.blocks.length })}
              </p>
              <div className="row">
                <Link
                  className="button"
                  href="/read"
                  onClick={() => {
                    setCurrentReading(item.reading);
                    setProgress(item.blockIndex);
                  }}
                >
                  {done ? tr("open") : tr("continueReading")}
                </Link>
                <button className="secondary" type="button" onClick={() => setPending(item.reading.id)}>
                  {tr("delete")}
                </button>
              </div>
              {pending === item.reading.id ? (
                <div className="stack">
                  <p>{tr("deleteAsk")}</p>
                  <div className="row">
                    <button
                      className="button"
                      type="button"
                      onClick={() => {
                        deleteFromLibrary(item.reading.id);
                        setItems(loadLibrary());
                        setPending(null);
                        setNote(tr("deleted"));
                      }}
                    >
                      {tr("delete")}
                    </button>
                    <button className="secondary" type="button" onClick={() => setPending(null)}>
                      {tr("keep")}
                    </button>
                  </div>
                </div>
              ) : null}
            </article>
          );
        })}
        {note ? <p>{note}</p> : null}
      </main>
    </>
  );
}
