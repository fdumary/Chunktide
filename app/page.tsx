"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";

export default function HomePage() {
  const { tr, settings, update, ready } = useApp();
  const router = useRouter();

  return (
    <>
      <Header />
      <main className="page hero">
        <h1>{tr("tagline")}</h1>
        <p className="lead">{tr("lead")}</p>
        <div className="actions">
          <Link className="button" href="/add">
            {tr("addText")}
          </Link>
          <Link className="button secondary" href="/add?sample=1">
            {tr("sample")}
          </Link>
        </div>
        <ol className="steps">
          <li>1. {tr("step1")}</li>
          <li>2. {tr("step2")}</li>
          <li>3. {tr("step3")}</li>
        </ol>
        <p className="muted">{tr("homeNote")}</p>
        <div className="row" style={{ marginTop: 24 }}>
          <button className="secondary" type="button" onClick={() => update({ uiLang: "en" })}>
            English
          </button>
          <button className="secondary" type="button" onClick={() => update({ uiLang: "de" })}>
            Deutsch
          </button>
          <button className="secondary" type="button" onClick={() => update({ uiLang: "ru" })}>
            Русский
          </button>
        </div>
      </main>
      {ready && !settings.seenIntro ? (
        <div className="overlay">
          <section className="card" style={{ width: "min(460px, calc(100% - 32px))", margin: "12vh auto" }}>
            <h2>{tr("introTitle")}</h2>
            <p>{tr("introAi")}</p>
            <p>{tr("introCare")}</p>
            <p>{tr("introSave")}</p>
            <button
              className="button"
              type="button"
              onClick={() => {
                update({ seenIntro: true });
                router.refresh();
              }}
            >
              {tr("continue")}
            </button>
          </section>
        </div>
      ) : null}
    </>
  );
}
