"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";
import { clearLibrary } from "@/lib/storage";
import type { Lang, Theme } from "@/lib/types";

export default function SettingsPage() {
  const { tr, settings, update } = useApp();
  const [ai, setAi] = useState<boolean | null>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    fetch("/api/prepare")
      .then((response) => response.json())
      .then((payload: { ai?: boolean }) => setAi(Boolean(payload.ai)))
      .catch(() => setAi(false));
  }, []);

  return (
    <>
      <Header />
      <main className="page stack">
        <h1>{tr("settings")}</h1>
        <section className="card stack">
          <h2>{tr("settingsReading")}</h2>
          <label>
            {tr("textSize")}
            <input
              type="range"
              min={16}
              max={28}
              value={settings.fontSize}
              onChange={(event) => update({ fontSize: Number(event.target.value) })}
            />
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
          <div className="theme row">
            {(["light", "sepia", "dark"] as Theme[]).map((theme) => (
              <button key={theme} type="button" aria-pressed={settings.theme === theme} onClick={() => update({ theme })}>
                {tr(theme === "light" ? "themeLight" : theme === "sepia" ? "themeSepia" : "themeDark")}
              </button>
            ))}
          </div>
          <div className="row">
            <span>{tr("uiLanguage")}</span>
            {(["en", "de", "ru"] as Lang[]).map((lang) => (
              <button key={lang} className="secondary" type="button" aria-pressed={settings.uiLang === lang} onClick={() => update({ uiLang: lang })}>
                {lang === "en" ? "English" : lang === "de" ? "Deutsch" : "Русский"}
              </button>
            ))}
          </div>
        </section>
        <section className="card stack">
          <h2>{tr("optionalHelp")}</h2>
          <label>
            <input type="checkbox" checked={settings.coach} onChange={(event) => update({ coach: event.target.checked })} /> {tr("coach")}
          </label>
          <label>
            <input type="checkbox" checked={settings.timer} onChange={(event) => update({ timer: event.target.checked })} /> {tr("timer")}
          </label>
          <label>
            <input type="checkbox" checked={settings.listen} onChange={(event) => update({ listen: event.target.checked })} /> {tr("listen")}
          </label>
        </section>
        <section className="card stack">
          <h2>{tr("privacy")}</h2>
          <p>{tr("privacyBody")}</p>
          {confirm ? (
            <div className="stack">
              <p>{tr("clearAsk")}</p>
              <button
                className="button"
                type="button"
                onClick={() => {
                  clearLibrary();
                  setConfirm(false);
                }}
              >
                {tr("clearLibrary")}
              </button>
            </div>
          ) : (
            <button className="secondary" type="button" onClick={() => setConfirm(true)}>
              {tr("clearLibrary")}
            </button>
          )}
        </section>
        <section className="card stack">
          <h2>{tr("aiDisclosure")}</h2>
          <p>{tr("aiBody")}</p>
          {ai === false ? <p className="muted">{tr("aiLocal")}</p> : null}
        </section>
        <section className="card stack">
          <h2>{tr("about")}</h2>
          <p>{tr("aboutBody")}</p>
        </section>
      </main>
    </>
  );
}
