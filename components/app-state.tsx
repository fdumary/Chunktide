"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { t, type MessageKey } from "@/lib/i18n";
import { loadSettings, saveSettings } from "@/lib/storage";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/types";

type AppState = {
  settings: Settings;
  ready: boolean;
  update: (patch: Partial<Settings>) => void;
  tr: (key: MessageKey, vars?: Record<string, string | number>) => string;
};

const Context = createContext<AppState | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setSettings(loadSettings());
    setReady(true);
    const reload = () => setSettings(loadSettings());
    window.addEventListener("chunktide:settings", reload);
    return () => window.removeEventListener("chunktide:settings", reload);
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.lang = settings.uiLang;
    document.documentElement.dataset.theme = settings.theme;
    saveSettings(settings);
    if (settings.updatedAt) {
      void import("@/lib/sync").then((mod) => mod.autoSync());
    }
  }, [ready, settings]);

  const value = useMemo<AppState>(
    () => ({
      settings,
      ready,
      update: (patch) =>
        setSettings((current) => ({ ...current, ...patch, updatedAt: new Date().toISOString() })),
      tr: (key, vars) => t(settings.uiLang, key, vars),
    }),
    [ready, settings],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useApp() {
  const value = useContext(Context);
  if (!value) throw new Error("App state missing");
  return value;
}
