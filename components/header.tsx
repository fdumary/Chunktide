"use client";

import Link from "next/link";
import { useApp } from "./app-state";

export function Header({ compact = false }: { compact?: boolean }) {
  const { tr } = useApp();
  return (
    <header className="topbar">
      <Link href="/" className="wordmark">
        Chunktide
      </Link>
      <nav className="nav">
        {compact ? null : (
          <>
            <Link href="/how">{tr("how")}</Link>
            <Link href="/privacy">{tr("privacy")}</Link>
          </>
        )}
        <Link href="/library">{tr("library")}</Link>
        <Link href="/settings">{tr("settings")}</Link>
      </nav>
    </header>
  );
}
