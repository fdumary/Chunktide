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

function storageArea(area: "local" | "session") {
  try {
    return area === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function readJson<T>(key: string, fallback: T, area: "local" | "session" = "local"): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = storageArea(area)?.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown, area: "local" | "session" = "local") {
  if (typeof window === "undefined") return;
  try {
    storageArea(area)?.setItem(key, JSON.stringify(value));
  } catch {
  }
}

function scheduleSync() {
  if (typeof window === "undefined") return;
  void import("./sync").then((mod) => mod.autoSync());
}

export function loadSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...readJson<Partial<Settings>>(SETTINGS_KEY, {}) };
}

export function saveSettings(settings: Settings) {
  writeJson(SETTINGS_KEY, settings);
}

export function loadLibrary(): SavedReading[] {
  return readJson<SavedReading[]>(LIBRARY_KEY, []).map((item) => ({
    ...item,
    finished: Boolean(item.finished),
  }));
}

export function writeLibrary(library: SavedReading[]) {
  writeJson(LIBRARY_KEY, library);
}

export function saveToLibrary(reading: Reading, blockIndex: number, finished = false) {
  const library = loadLibrary().filter((item) => item.reading.id !== reading.id);
  library.unshift({ reading, blockIndex, finished, savedAt: new Date().toISOString() });
  writeLibrary(library);
  scheduleSync();
}

export type Tombstone = { id: string; at: string };
const TOMBSTONE_KEY = "chunktide.tombstones";

export function addTombstone(id: string) {
  const list = readTombstones().filter((item) => item.id !== id);
  list.push({ id, at: new Date().toISOString() });
  writeJson(TOMBSTONE_KEY, list);
}

export function readTombstones(): Tombstone[] {
  return readJson<Tombstone[]>(TOMBSTONE_KEY, []);
}

export function clearTombstones() {
  if (typeof window === "undefined") return;
  try {
    storageArea("local")?.removeItem(TOMBSTONE_KEY);
  } catch {
  }
}

export function deleteFromLibrary(id: string) {
  writeLibrary(loadLibrary().filter((item) => item.reading.id !== id));
  addTombstone(id);
  scheduleSync();
}

export function clearLibrary() {
  for (const item of loadLibrary()) addTombstone(item.reading.id);
  if (typeof window === "undefined") return;
  try {
    storageArea("local")?.removeItem(LIBRARY_KEY);
  } catch {
  }
  scheduleSync();
}

export function mergeLibrary(local: SavedReading[], remote: SavedReading[]): SavedReading[] {
  const byId = new Map<string, SavedReading>();
  for (const item of [...local, ...remote]) {
    const existing = byId.get(item.reading.id);
    if (!existing || item.savedAt > existing.savedAt) byId.set(item.reading.id, item);
  }
  return [...byId.values()].sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
}

export function setCurrentReading(reading: Reading) {
  writeJson(CURRENT_KEY, reading, "session");
}

export function getCurrentReading(): Reading | null {
  return readJson<Reading | null>(CURRENT_KEY, null, "session");
}

export function clearCurrentReading() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(CURRENT_KEY);
    window.sessionStorage.removeItem(PROGRESS_KEY);
  } catch {
  }
}

export function setProgress(index: number) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PROGRESS_KEY, String(index));
  } catch {
  }
}

export function getProgress(): number {
  if (typeof window === "undefined") return 0;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(PROGRESS_KEY);
  } catch {
    raw = null;
  }
  const value = raw ? Number(raw) : 0;
  return Number.isFinite(value) ? value : 0;
}
