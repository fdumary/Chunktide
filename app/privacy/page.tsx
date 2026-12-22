"use client";

import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";

export default function PrivacyPage() {
  const { tr } = useApp();
  return (
    <>
      <Header />
      <main className="page stack">
        <h1>{tr("privacy")}</h1>
        <p>{tr("privacyBody")}</p>
        <p>{tr("introCare")}</p>
        <p>{tr("aiBody")}</p>
      </main>
    </>
  );
}
