import type { PersistedFlightSession } from "../types/acars";

// IndexedDB is separate from the recovery journal. Only confirmed recordings can rotate out.
export type ArchiveEntry = Pick<
  PersistedFlightSession,
  "pirep_id" | "dispatch" | "recording" | "rule_events" | "monitor" | "saved_at"
> & Partial<Pick<PersistedFlightSession,"departure_metrics"|"landing_metrics">>;
function openArchive(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("opensim-replays-v1", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("recordings");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("Recording archive is busy"));
  });
}
export async function archiveRecording(account: string, session: PersistedFlightSession) {
  if (!session.recording || session.demo) return;
  const db = await openArchive();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("recordings", "readwrite");
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore("recordings"),
        key = [account, session.pirep_id];
      const index = store.get(account);
      const { recording, rule_events, monitor, saved_at, pirep_id, dispatch } = session;
      const entry: ArchiveEntry = {
        departure_metrics:session.departure_metrics,landing_metrics:session.landing_metrics,
        recording,
        rule_events,
        monitor,
        saved_at,
        pirep_id,
        dispatch: {
          ...dispatch,
          site_dispatch_url: "",
          simbrief: { ...dispatch.simbrief, ofp_text: null, weather: null },
        },
      };
      store.put(entry, key);
      index.onsuccess = () => {
        const ids = [pirep_id, ...((index.result ?? []) as string[]).filter((id) => id !== pirep_id)];
        for (const old of ids.slice(10)) store.delete([account, old]);
        store.put(ids.slice(0, 10), account);
      };
    });
  } finally {
    db.close();
  }
}
export async function localReplay(account: string, id: string): Promise<ArchiveEntry | undefined> {
  const db = await openArchive();
  try {
    return await new Promise<ArchiveEntry | undefined>((resolve, reject) => {
      const req = db.transaction("recordings").objectStore("recordings").get([account, id]);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}
export async function archiveIndex(account: string): Promise<string[]> {
  const db = await openArchive();
  try {
    return await new Promise<string[]>((resolve, reject) => {
      const req = db.transaction("recordings").objectStore("recordings").get(account);
      req.onsuccess = () => resolve(req.result ?? []);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}
