import type { PilotSession, Reading } from "./types";

const CONSENT_KEY = "chunktide.pilot.consent";
const SESSIONS_KEY = "chunktide.pilot.sessions";
const ACTIVE_KEY = "chunktide.pilot.active";

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
  }
}

export function pilotConsent(): boolean {
  return read<boolean>(CONSENT_KEY, false);
}

export function setPilotConsent(value: boolean) {
  write(CONSENT_KEY, value);
}

export function loadSessions(): PilotSession[] {
  return read<PilotSession[]>(SESSIONS_KEY, []);
}

function saveSessions(list: PilotSession[]) {
  write(SESSIONS_KEY, list.slice(-200));
}

function update(sessionId: string, patch: (session: PilotSession) => PilotSession) {
  const list = loadSessions();
  const index = list.findIndex((item) => item.id === sessionId);
  if (index < 0) return null;
  list[index] = patch(list[index]);
  saveSessions(list);
  return list[index];
}

export function startSession(reading: Reading, firstBlockIndex: number): string | null {
  if (!pilotConsent()) return null;
  const active = read<string | null>(ACTIVE_KEY, null);
  const existing = active ? loadSessions().find((item) => item.id === active) : null;
  if (existing && existing.readingId === reading.id && !existing.finishedAt) {
    markBlock(existing.id, firstBlockIndex);
    return existing.id;
  }
  const session: PilotSession = {
    id: crypto.randomUUID(),
    readingId: reading.id,
    title: reading.title,
    language: reading.language,
    level: reading.level,
    preparedWith: reading.preparedWith,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    seconds: 0,
    blocksSeen: 0,
    totalBlocks: reading.blocks.length,
    checksAsked: 0,
    checksCorrect: 0,
  };
  saveSessions([...loadSessions(), session]);
  write(ACTIVE_KEY, session.id);
  markBlock(session.id, firstBlockIndex);
  return session.id;
}

const seenBlocks = new Map<string, Set<number>>();

export function markBlock(sessionId: string, blockIndex: number) {
  const set = seenBlocks.get(sessionId) ?? new Set<number>();
  set.add(blockIndex);
  seenBlocks.set(sessionId, set);
  update(sessionId, (session) => ({
    ...session,
    blocksSeen: set.size,
    seconds: Math.max(0, Math.round((Date.now() - new Date(session.startedAt).getTime()) / 1000)),
  }));
}

export function markCheck(sessionId: string, correct: boolean) {
  update(sessionId, (session) => ({
    ...session,
    checksAsked: session.checksAsked + 1,
    checksCorrect: session.checksCorrect + (correct ? 1 : 0),
  }));
}

export function finishSession(sessionId: string) {
  update(sessionId, (session) => ({
    ...session,
    finishedAt: session.finishedAt ?? new Date().toISOString(),
    seconds: Math.max(0, Math.round((Date.now() - new Date(session.startedAt).getTime()) / 1000)),
  }));
  const active = read<string | null>(ACTIVE_KEY, null);
  if (active === sessionId) write(ACTIVE_KEY, null);
}

export function deleteSessions() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SESSIONS_KEY);
    window.localStorage.removeItem(ACTIVE_KEY);
  } catch {
  }
}

export function sessionsCsv(sessions: PilotSession[]): string {
  const header = [
    "session_id",
    "reading_id",
    "title",
    "language",
    "level",
    "prepared_with",
    "started_at",
    "finished_at",
    "seconds",
    "blocks_seen",
    "total_blocks",
    "task_completion",
    "checks_asked",
    "checks_correct",
  ];
  const escape = (value: string | number | null) => {
    const text = value === null ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = sessions.map((session) =>
    [
      session.id,
      session.readingId,
      session.title,
      session.language,
      session.level,
      session.preparedWith,
      session.startedAt,
      session.finishedAt ?? "",
      session.seconds,
      session.blocksSeen,
      session.totalBlocks,
      session.totalBlocks ? (session.blocksSeen / session.totalBlocks).toFixed(3) : "0",
      session.checksAsked,
      session.checksCorrect,
    ]
      .map(escape)
      .join(","),
  );
  return [header.join(","), ...lines].join("\n");
}
