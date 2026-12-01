export interface HoppieMessage {
  from: string;
  type: string;
  packet: string;
  receivedAt: string;
}

const HOPPIE_URL = "https://www.hoppie.nl/acars/system/connect.html";

async function hoppieCall(params: Record<string, string>): Promise<string> {
  const qs = new URLSearchParams(params).toString();
  const fullUrl = `${HOPPIE_URL}?${qs}`;

  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    const { invoke } = await import("@tauri-apps/api/core");
    const res = await invoke<{ status: number; body: string }>("native_http_request", {
      req: { url: fullUrl, method: "GET", headers: {}, body: null },
    });
    return res.body.trim();
  }

  const res = await fetch(fullUrl);
  return (await res.text()).trim();
}

export async function pollHoppieInbox(logon: string, callsign: string): Promise<HoppieMessage[]> {
  if (!logon.trim() || !callsign.trim()) return [];
  const raw = await hoppieCall({
    logon: logon.trim(),
    from: callsign.trim().toUpperCase(),
    to: "SERVER",
    type: "poll",
    packet: "",
  });

  if (!raw.startsWith("ok")) return [];
  const matches = Array.from(raw.matchAll(/\{(\S+)\s+(\S+)\s+\{([^}]*)\}\}/g));
  const now = new Date().toISOString();
  return matches.map((m) => ({
    from: m[1],
    type: m[2],
    packet: m[3].trim(),
    receivedAt: now,
  }));
}

export async function sendHoppieMessage(
  logon: string,
  fromCallsign: string,
  toCallsign: string,
  type: "telex" | "inforeq",
  packet: string,
): Promise<string> {
  return hoppieCall({
    logon: logon.trim(),
    from: fromCallsign.trim().toUpperCase(),
    to: toCallsign.trim().toUpperCase(),
    type,
    packet: packet.trim(),
  });
}
