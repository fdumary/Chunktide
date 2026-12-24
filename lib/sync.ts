import { getSupabase, supabaseConfigured } from "./supabase";
import { loadLibrary, loadSettings, mergeLibrary, writeLibrary, saveSettings, addTombstone, readTombstones } from "./storage";
import type { SavedReading, Settings } from "./types";

type RemoteReading = {
  user_id: string;
  reading_id: string;
  reading: SavedReading["reading"];
  block_index: number;
  finished: boolean;
  saved_at: string;
};

let timer: ReturnType<typeof setTimeout> | null = null;
let running = false;

export function syncAvailable() {
  return supabaseConfigured();
}

export async function currentUser() {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

export async function signUpWithEmail(email: string, password: string) {
  const supabase = getSupabase();
  if (!supabase) return { error: "sync_off" as const };
  const { error } = await supabase.auth.signUp({ email, password });
  return { error: error?.message };
}

export async function signInWithEmail(email: string, password: string) {
  const supabase = getSupabase();
  if (!supabase) return { error: "sync_off" as const };
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return { error: error?.message };
}

export async function signOutNow() {
  const supabase = getSupabase();
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function pullAndMerge(): Promise<{ merged: boolean; error?: string }> {
  const supabase = getSupabase();
  if (!supabase) return { merged: false, error: "sync_off" };
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return { merged: false, error: "signed_out" };

  const [{ data: rows, error: readError }, { data: settingsRow }] = await Promise.all([
    supabase.from("saved_readings").select("*").eq("user_id", user.id),
    supabase.from("user_settings").select("*").eq("user_id", user.id).maybeSingle(),
  ]);
  if (readError) return { merged: false, error: readError.message };

  const tombstones = readTombstones();
  const remote: SavedReading[] = [];
  const resurrected: string[] = [];

  for (const row of (rows ?? []) as RemoteReading[]) {
    const savedAt = row.saved_at;
    const tomb = tombstones.find((item) => item.id === row.reading_id);
    if (tomb && tomb.at >= savedAt) {
      resurrected.push(row.reading_id);
      continue;
    }
    remote.push({
      reading: row.reading,
      blockIndex: row.block_index,
      finished: row.finished,
      savedAt,
    });
  }

  const merged = mergeLibrary(loadLibrary(), remote);
  writeLibrary(merged);

  const localSettings = loadSettings();
  if (settingsRow) {
    const remoteSettings = settingsRow.settings as Settings;
    const remoteAt = String(settingsRow.updated_at ?? "");
    if (remoteAt && (!localSettings.updatedAt || remoteAt > localSettings.updatedAt)) {
      saveSettings({ ...remoteSettings, updatedAt: remoteAt });
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("chunktide:settings"));
      }
    }
  }

  if (resurrected.length) {
    await supabase.from("saved_readings").delete().eq("user_id", user.id).in("reading_id", resurrected);
  }
  return { merged: true };
}

export async function pushLibrary() {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, error: "sync_off" };
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return { ok: false, error: "signed_out" };

  const library = loadLibrary();
  const rows: RemoteReading[] = library.map((item) => ({
    user_id: user.id,
    reading_id: item.reading.id,
    reading: item.reading,
    block_index: item.blockIndex,
    finished: item.finished,
    saved_at: item.savedAt,
  }));

  if (rows.length) {
    const { error } = await supabase.from("saved_readings").upsert(rows, { onConflict: "user_id,reading_id" });
    if (error) return { ok: false, error: error.message };
  }

  const tombstones = readTombstones();
  if (tombstones.length) {
    const { error } = await supabase
      .from("saved_readings")
      .delete()
      .eq("user_id", user.id)
      .in("reading_id", tombstones.map((item) => item.id));
    if (!error) {
      const { clearTombstones } = await import("./storage");
      clearTombstones();
    }
  }

  const settings = loadSettings();
  const updatedAt = settings.updatedAt ?? new Date().toISOString();
  const { error: settingsError } = await supabase
    .from("user_settings")
    .upsert({ user_id: user.id, settings, updated_at: updatedAt }, { onConflict: "user_id" });
  if (settingsError) return { ok: false, error: settingsError.message };
  return { ok: true };
}

export async function autoSync(debounceMs = 800) {
  if (!syncAvailable() || typeof window === "undefined") return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    if (running) return;
    running = true;
    try {
      const result = await pullAndMerge();
      if (result.merged) await pushLibrary();
      window.dispatchEvent(new CustomEvent("chunktide:synced"));
    } catch {
    } finally {
      running = false;
    }
  }, debounceMs);
}

export async function syncNow() {
  const pulled = await pullAndMerge();
  if (!pulled.merged) return { ok: false, error: pulled.error };
  const pushed = await pushLibrary();
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("chunktide:synced"));
  return pushed;
}

export { addTombstone };
