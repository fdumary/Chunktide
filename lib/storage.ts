import {
  DEFAULT_SETTINGS,
  type Reading,
  type SavedReading,
  type Settings,
} from "./types";

const SETTINGS_KEY = "chunktide.settings";
const LIBRARY_KEY = "chunktide.library";
const CURRENT_KEY = "chunktide.current";
const PROGRESS_KEY = "chunktide.progress";

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...readJson<Partial<Settings>>(SETTINGS_KEY, {}) };
}

export function saveSettings(settings: Settings) {
  window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadLibrary(): SavedReading[] {
  return readJson<SavedReading[]>(LIBRARY_KEY, []).map((item) => ({
    ...item,
    finished: Boolean(item.finished),
  }));
}

export function saveToLibrary(reading: Reading, blockIndex: number, finished = false) {
  const library = loadLibrary().filter((item) => item.reading.id !== reading.id);
  library.unshift({ reading, blockIndex, finished, savedAt: new Date().toISOString() });
  window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(library));
}

export function deleteFromLibrary(id: string) {
  const library = loadLibrary().filter((item) => item.reading.id !== id);
  window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(library));
}

export function clearLibrary() {
  window.localStorage.removeItem(LIBRARY_KEY);
}

export function setCurrentReading(reading: Reading) {
  window.sessionStorage.setItem(CURRENT_KEY, JSON.stringify(reading));
}

export function getCurrentReading(): Reading | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(CURRENT_KEY);
    return raw ? (JSON.parse(raw) as Reading) : null;
  } catch {
    return null;
  }
}

export function clearCurrentReading() {
  window.sessionStorage.removeItem(CURRENT_KEY);
  window.sessionStorage.removeItem(PROGRESS_KEY);
}

export function setProgress(index: number) {
  window.sessionStorage.setItem(PROGRESS_KEY, String(index));
}

export function getProgress(): number {
  if (typeof window === "undefined") return 0;
  const raw = window.sessionStorage.getItem(PROGRESS_KEY);
  const value = raw ? Number(raw) : 0;
  return Number.isFinite(value) ? value : 0;
}
