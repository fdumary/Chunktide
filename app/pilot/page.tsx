"use client";

import { useEffect, useState } from "react";
import { Header } from "@/components/header";
import { useApp } from "@/components/app-state";
import { deleteSessions, loadSessions, pilotConsent, sessionsCsv, setPilotConsent } from "@/lib/pilot";
import type { PilotSession } from "@/lib/types";

export default function PilotPage() {
  const { tr } = useApp();
  const [consent, setConsent] = useState(false);
  const [sessions, setSessions] = useState<PilotSession[]>([]);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setConsent(pilotConsent());
    setSessions(loadSessions());
  }, []);

  function download() {
    const blob = new Blob([sessionsCsv(loadSessions())], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "chunktide-pilot.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <>
      <Header />
      <main className="page stack">
        <h1>{tr("pilotTitle")}</h1>
        <p className="muted">{tr("pilotLead")}</p>

        {!consent ? (
          <section className="card stack">
            <h2>{tr("pilotConsentTitle")}</h2>
            <p>{tr("pilotConsentBody")}</p>
            <button
              className="button"
              type="button"
              onClick={() => {
                setPilotConsent(true);
                setConsent(true);
              }}
            >
              {tr("pilotAgree")}
            </button>
          </section>
        ) : (
          <section className="card stack">
            <p>{tr("pilotConsentBody")}</p>
            {confirmWithdraw ? (
              <div className="stack">
                <p>{tr("pilotWithdrawAsk")}</p>
                <div className="row">
                  <button
                    className="button"
                    type="button"
                    onClick={() => {
                      setPilotConsent(false);
                      setConsent(false);
                      setConfirmWithdraw(false);
                    }}
                  >
                    {tr("pilotWithdraw")}
                  </button>
                  <button className="secondary" type="button" onClick={() => setConfirmWithdraw(false)}>
                    {tr("pilotNo")}
                  </button>
                </div>
              </div>
            ) : (
              <button className="secondary" type="button" onClick={() => setConfirmWithdraw(true)}>
                {tr("pilotWithdraw")}
              </button>
            )}
          </section>
        )}

        <section className="stack">
          <h2>{tr("pilotSessions")}</h2>
          {sessions.length === 0 ? <p>{tr("pilotNoSessions")}</p> : null}
          {[...sessions].reverse().map((session) => (
            <article className="card" key={session.id}>
              <strong>{session.title}</strong>
              <p className="muted">
                {tr("pilotRow", {
                  date: new Date(session.startedAt).toLocaleString(),
                  seconds: session.seconds,
                  seen: session.blocksSeen,
                  total: session.totalBlocks,
                })}
              </p>
              <p className="muted">
                {session.language.toUpperCase()} · {tr(session.level)} · {session.preparedWith} · {session.checksCorrect}/{session.checksAsked}
              </p>
            </article>
          ))}
          <div className="row">
            <button className="secondary" type="button" disabled={sessions.length === 0} onClick={download}>
              {tr("pilotDownload")}
            </button>
            {confirmClear ? (
              <div className="row">
                <span>{tr("pilotClearAsk")}</span>
                <button
                  className="button"
                  type="button"
                  onClick={() => {
                    deleteSessions();
                    setSessions([]);
                    setConfirmClear(false);
                  }}
                >
                  {tr("pilotYes")}
                </button>
                <button className="secondary" type="button" onClick={() => setConfirmClear(false)}>
                  {tr("pilotNo")}
                </button>
              </div>
            ) : (
              <button className="secondary" type="button" disabled={sessions.length === 0} onClick={() => setConfirmClear(true)}>
                {tr("pilotClear")}
              </button>
            )}
          </div>
        </section>
      </main>
    </>
  );
}
