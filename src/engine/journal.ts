import type { PersistedFlightSession } from "../types/acars";

const STORAGE_KEY = "jgo_acars_active_flight_v1";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

let journalQueue:Promise<void>=Promise.resolve();
export function saveFlightSnapshot(session: PersistedFlightSession): Promise<void> {
  const frozen=JSON.parse(JSON.stringify(session)) as PersistedFlightSession;
  const write=journalQueue.catch(()=>{}).then(()=>writeFlightSnapshot(frozen));journalQueue=write;return write;
}
async function writeFlightSnapshot(session: PersistedFlightSession): Promise<void> {
  if (isTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("journal_append", { entry: session });
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore quota errors
  }
}

export async function loadInterruptedFlight(): Promise<PersistedFlightSession | null> {
  if (isTauri()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const entries = await invoke<PersistedFlightSession[]>("journal_load");
      if (entries.length > 0) {
        return entries[entries.length - 1];
      }
    } catch {
      // fall through to localStorage
    }
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PersistedFlightSession) : null;
  } catch {
    return null;
  }
}

export async function clearFlightJournal(): Promise<void> {
  await journalQueue.catch(()=>{});
  if (isTauri()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("journal_clear");
    } catch {
      // ignore
    }
  }
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
