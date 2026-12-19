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
  } catch (error) {
    if(!isTauri())throw error;
    // A stale browser mirror could resurrect an earlier flight and exhaust receipt space.
    // Only retire that mirror after the native write above has succeeded.
    try{localStorage.removeItem(STORAGE_KEY)}catch{/* Native journal is already durable. */}
  }
}

function validateSession(value:unknown):PersistedFlightSession{
  const saved=value as PersistedFlightSession;
  if(!saved||typeof saved.pirep_id!=="string"||!saved.pirep_id||!saved.dispatch?.departure?.icao||!saved.dispatch?.arrival?.icao||typeof saved.phase!=="string"||!saved.oooi||!Array.isArray(saved.rule_events)||!saved.departure_metrics||!saved.landing_metrics)
    throw new Error("The saved flight is unreadable. It has been preserved; export diagnostics before attempting recovery.");
  return saved;
}
export async function loadInterruptedFlight(): Promise<PersistedFlightSession | null> {
  let nativeError:unknown=null;
  if (isTauri()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const entries = await invoke<PersistedFlightSession[]>("journal_load");
      if (entries.length > 0) return validateSession(entries[entries.length - 1]);
    } catch (error) {nativeError=error;}
  }
  const raw=localStorage.getItem(STORAGE_KEY);
  if(raw){try{return validateSession(JSON.parse(raw));}catch{throw new Error("The saved flight is unreadable. It has been preserved; do not start a replacement flight.");}}
  if(nativeError)throw new Error("The flight recovery journal could not be read: "+String(nativeError));
  return null;
}

export function clearFlightJournal(): Promise<void> {
  const clean=journalQueue.catch(()=>{}).then(removeCheckpoint);
  journalQueue=clean;
  return clean;
}
async function removeCheckpoint():Promise<void>{
  if (isTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("journal_clear");
  }
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) { throw new Error("Could not clear the local recovery copy: "+String(error)); }
}
