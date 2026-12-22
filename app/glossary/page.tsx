"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";
import { getCurrentReading } from "@/lib/storage";
import type { Reading } from "@/lib/types";

export default function GlossaryPage() {
  const { tr } = useApp();
  const [reading, setReading] = useState<Reading | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    setReading(getCurrentReading());
  }, []);

  const terms = useMemo(() => {
    const list = reading?.glossary ?? [];
    const needle = query.trim().toLowerCase();
    if (!needle) return list;
    return list.filter((item) => item.term.toLowerCase().includes(needle) || item.definition.toLowerCase().includes(needle));
  }, [query, reading]);

  return (
    <>
      <Header compact />
      <main className="page stack">
        <h1>{tr("glossary")}</h1>
        <p className="muted">{tr("glossaryLead")}</p>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tr("searchTerms")} />
        {terms.length === 0 ? <p>{tr("noTerm")}</p> : null}
        {terms.map((item) => (
          <article className="card" key={item.term}>
            <h2>{item.term}</h2>
            <p>{item.definition}</p>
            <Link href={`/read?block=${item.blockId}`}>{tr("goBlock")}</Link>
          </article>
        ))}
        <Link href="/read">{tr("backToReading")}</Link>
      </main>
    </>
  );
}
