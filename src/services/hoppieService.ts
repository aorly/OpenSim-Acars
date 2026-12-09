import type { ActiveDispatch, OooiTimes } from "../types/acars";

export interface HoppieMessage {
  from: string;
  type: string;
  packet: string;
  receivedAt: string;
}

const HOPPIE_URL = "https://www.hoppie.nl/acars/system/connect.html";

async function hoppieCall(params: Record<string, string>): Promise<string> {
  const qs = new URLSearchParams(params).toString();


  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    const { invoke } = await import("@tauri-apps/api/core");
    const res = await invoke<{ status: number; body: string }>("native_http_request", {
      req: { url: HOPPIE_URL, method: "POST", headers: {"Content-Type":"application/x-www-form-urlencoded"}, body: qs },
    });
    return res.body.trim();
  }

  const res = await fetch(HOPPIE_URL,{method:"POST",body:new URLSearchParams(params),redirect:"error",credentials:"omit"});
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
  type: "telex" | "inforeq" | "cpdlc",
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

let cpdlcSeq = 1;

export async function sendCpdlcQuickReply(
  logon: string,
  callsign: string,
  atcStation: string,
  reply: "WILCO" | "ROGER" | "STANDBY" | "UNABLE",
  incomingPacket?: string,
): Promise<string> {
  const refMatch = incomingPacket?.match(/^\/data2\/(\d+)\//i);
  const refId = refMatch ? refMatch[1] : "";
  const seq = cpdlcSeq++;
  const packet = `/data2/${seq}/${refId}/N/${reply}`;
  return sendHoppieMessage(logon, callsign, atcStation, "cpdlc", packet);
}

export async function requestHoppieDatis(
  logon: string,
  callsign: string,
  icao: string,
  network: "IVAO" | "VATSIM",
): Promise<string> {
  const request = network === "IVAO" ? "ivaoatis" : "vatatis";
  const raw = await sendHoppieMessage(logon, callsign, "SERVER", "inforeq", request+" "+icao.trim().toUpperCase());
  if (!/^ok(?:\s|$)/i.test(raw)) throw new Error("Hoppie declined the D-ATIS request. Check your logon and callsign.");
  const text = raw.slice(2).trim().replace(/^\{([\s\S]*)\}$/, "$1").trim();
  if (!text) throw new Error("Hoppie returned no ATIS text for "+icao+".");
  return text;
}

export function formatLoadsheetTelex(dispatch: ActiveDispatch): string {
  const ls = dispatch.simbrief.loadsheet;
  const u = (ls?.units ?? "kg").toUpperCase();
  const lines = [
    `JGO OPS FINAL LOADSHEET ${dispatch.callsign}`,
    `${dispatch.departure.icao}-${dispatch.arrival.icao} ${dispatch.aircraft?.icao ?? ""} ${dispatch.aircraft?.registration ?? ""}`.trim(),
    `RWY ${dispatch.simbrief.departure_rwy ?? "TBD"} SID ${dispatch.simbrief.sid ?? "TBD"} CRZ FL${dispatch.simbrief.cruise_fl ?? "---"} CI ${ls?.cost_index ?? "--"}`,
  ];
  if (ls) {
    lines.push(
      `PAX ${ls.pax_count ?? "--"} CARGO ${ls.cargo ?? "--"} ${u} PAYLOAD ${ls.payload ?? "--"} ${u}`,
      `ZFW ${ls.est_zfw ?? "--"} TOW ${ls.est_tow ?? "--"} LDW ${ls.est_ldw ?? "--"} ${u}`,
      `BLOCK ${ls.fuel_block ?? "--"} TRIP ${ls.fuel_trip ?? "--"} TAXI ${ls.fuel_taxi ?? "--"} RES ${ls.fuel_reserve ?? "--"} ${u}`,
    );
  }
  return lines.join("\n");
}

export function formatArrivalGateTelex(
  dispatch: ActiveDispatch,
  standName: string,
  qnhHpa: number | null,
): string {
  const rwy = dispatch.simbrief.arrival_rwy ? `EXP RWY ${dispatch.simbrief.arrival_rwy}` : "EXP ARR RWY";
  const qnh = qnhHpa ? `Q${Math.round(qnhHpa)}` : "";
  return [
    `JGO OPS ARRIVAL GATE ${dispatch.callsign}`,
    `${dispatch.arrival.icao} ASSIGNED ${standName.toUpperCase()}`,
    `${rwy}${qnh ? ` · ${qnh}` : ""}`,
  ].join("\n");
}

export function formatDebriefTelex(
  dispatch: ActiveDispatch,
  oooi: OooiTimes,
  touchdownVs: number | null,
  touchdownG: number | null,
  score: number,
): string {
  const f = (iso: string | null) => {
    if (!iso) return "----";
    const d = new Date(iso);
    return `${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}Z`;
  };
  const td = touchdownVs != null ? `${Math.round(touchdownVs)} FPM / ${(touchdownG ?? 1).toFixed(2)}G` : "N/A";
  return [
    `JGO OPS FLIGHT COMPLETE ${dispatch.callsign}`,
    `OUT ${f(oooi.out_utc)} OFF ${f(oooi.off_utc)} ON ${f(oooi.on_utc)} IN ${f(oooi.in_utc)}`,
    `TOUCHDOWN ${td} · SCORE ${score} PTS`,
  ].join("\n");
}
