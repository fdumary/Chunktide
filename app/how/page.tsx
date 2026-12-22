"use client";

import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";

export default function HowPage() {
  const { tr } = useApp();
  return (
    <>
      <Header />
      <main className="page stack">
        <h1>{tr("how")}</h1>
        <p>{tr("howBody")}</p>
      </main>
    </>
  );
}
