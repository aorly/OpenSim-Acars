export type OnlineNetwork = "vatsim" | null;

/**
 * Checks VATSIM's free public data feed to see if the active callsign is currently flying online.
 */
export async function detectOnlineNetwork(callsign: string): Promise<OnlineNetwork> {
  const target = callsign.trim().toUpperCase();
  if (!target) return null;
  const url = "https://data.vatsim.net/v3/vatsim-data.json";

  try {
    let text: string;
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      const { invoke } = await import("@tauri-apps/api/core");
      const res = await invoke<{ status: number; body: string }>("native_http_request", {
        req: { url, method: "GET", headers: { Accept: "application/json" }, body: null },
      });
      if (res.status < 200 || res.status >= 300) return null;
      text = res.body;
    } else {
      const res = await fetch(url);
      if (!res.ok) return null;
      text = await res.text();
    }

    // Fast substring check before JSON parsing to keep memory/CPU minimal
    if (!text.includes(`"callsign":"${target}"`)) {
      return null;
    }
    return "vatsim";
  } catch {
    return null;
  }
}
