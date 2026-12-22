"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";
import { clearLibrary } from "@/lib/storage";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import { currentUser, signInWithEmail, signOutNow, signUpWithEmail, syncNow } from "@/lib/sync";
import type { Lang, Theme } from "@/lib/types";

export default function SettingsPage() {
  const { tr, settings, update } = useApp();
  const [ai, setAi] = useState<boolean | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const configured = supabaseConfigured();

  useEffect(() => {
    fetch("/api/prepare")
      .then((response) => response.json())
      .then((payload: { ai?: boolean }) => setAi(Boolean(payload.ai)))
      .catch(() => setAi(false));
  }, []);

  useEffect(() => {
    if (!configured) return;
    void currentUser().then((found) => setUser(found?.email ?? null));
    const supabase = getSupabase();
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user?.email ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, [configured]);

  async function runSync() {
    setBusy(true);
    setMessage("");
    try {
      const result = await syncNow();
      setMessage(result.ok ? tr("syncDone") : tr("syncFailed", { msg: result.error ?? "unknown" }));
    } catch (error) {
      setMessage(tr("syncFailed", { msg: error instanceof Error ? error.message : "unknown" }));
    } finally {
      setBusy(false);
    }
  }

  async function submit(mode: "in" | "up") {
    setBusy(true);
    setMessage("");
    const result = mode === "in" ? await signInWithEmail(email, password) : await signUpWithEmail(email, password);
    if (result.error) {
      setBusy(false);
      setMessage(tr("syncFailed", { msg: result.error }));
      return;
    }
    const found = await currentUser();
    setUser(found?.email ?? null);
    if (found) await runSync();
    else {
      setBusy(false);
      setMessage(tr("confirmEmail"));
    }
  }

  return (
    <>
      <Header />
      <main className="page stack">
        <h1>{tr("settings")}</h1>

        <section className="card stack" id="account">
          <h2>{tr("account")}</h2>
          <p className="muted">{tr("accountLead")}</p>
          {!configured ? (
            <p className="muted">{tr("accountOff")}</p>
          ) : user ? (
            <>
              <p>{tr("signedInAs", { email: user })}</p>
              <p className="muted">{tr("syncNote")}</p>
              <div className="row">
                <button className="button" type="button" disabled={busy} onClick={runSync}>
                  {busy ? tr("syncBusy") : tr("syncNow")}
                </button>
                <button
                  className="secondary"
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await signOutNow();
                    setUser(null);
                    setMessage("");
                  }}
                >
                  {tr("signOut")}
                </button>
              </div>
            </>
          ) : (
            <>
              <label>
                {tr("email")}
                <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
              </label>
              <label>
                {tr("password")}
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  minLength={6}
                />
              </label>
              <div className="row">
                <button className="button" type="button" disabled={busy || !email || password.length < 6} onClick={() => submit("in")}>
                  {tr("signIn")}
                </button>
                <button className="secondary" type="button" disabled={busy || !email || password.length < 6} onClick={() => submit("up")}>
                  {tr("signUp")}
                </button>
              </div>
              <p className="muted">{tr("syncNote")}</p>
            </>
          )}
          {message ? <p className="note">{message}</p> : null}
        </section>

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
          <h2>{tr("pilot")}</h2>
          <p>{tr("pilotLead")}</p>
          <Link href="/pilot">{tr("pilotTitle")}</Link>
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
