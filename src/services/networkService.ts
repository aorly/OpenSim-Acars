export interface OwnTrafficIdentity {callsigns:string[];pilotId?:number;pirepId?:string|null}
const normalizeCallsign=(v:unknown)=>typeof v==='string'?v.toUpperCase().replace(/[^A-Z0-9]/g,''):'';
export function isOwnTraffic(row:{id?:unknown;user_id?:unknown;user?:{id?:unknown};pirep_id?:unknown;pirep?:{id?:unknown;user_id?:unknown;user?:{id?:unknown};callsign?:unknown;flight_number?:unknown};callsign?:unknown;ident?:unknown;flight_number?:unknown},own?:OwnTrafficIdentity) {
  if(!own)return false;
  if(own.pilotId!=null&&[row.user_id,row.user?.id,row.pirep?.user_id,row.pirep?.user?.id].some(id=>id!=null&&String(id)===String(own.pilotId)))return true;
  if(own.pirepId&&[row.pirep_id,row.pirep?.id,row.id].some(id=>id!=null&&String(id)===own.pirepId))return true;
  const callsigns=new Set(own.callsigns.map(normalizeCallsign).filter(Boolean));
  return [row.callsign,row.ident,row.flight_number,row.pirep?.callsign,row.pirep?.flight_number].some(value=>callsigns.has(normalizeCallsign(value)));
}
export type OnlineNetwork = "vatsim" | null;

export interface OnlineTrafficPilot {
  callsign: string;
  pilotName?: string;
  lat: number;
  lon: number;
  heading: number;
  altitudeFt: number;
  gsKt: number;
  aircraft: string;
  dep: string;
  arr: string;
  source: "company" | "vatsim";
}

async function fetchJsonText(url: string, headers: Record<string, string> = {}): Promise<string | null> {
  try {
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      const { invoke } = await import("@tauri-apps/api/core");
      const res = await invoke<{ status: number; body: string }>("native_http_request", {
        req: { url, method: "GET", headers: { Accept: "application/json", ...headers }, body: null },
      });
      if (res.status < 200 || res.status >= 300) return null;
      return res.body;
    }
    const res = await fetch(url, { headers: { Accept: "application/json", ...headers } });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

/**
 * Checks VATSIM's free public data feed to see if the active callsign is currently flying online.
 */
export async function detectOnlineNetwork(callsign: string): Promise<OnlineNetwork> {
  const target = callsign.trim().toUpperCase();
  if (!target) return null;
  const text = await fetchJsonText("https://data.vatsim.net/v3/vatsim-data.json");
  if (!text) return null;
  return text.includes(`"callsign":"${target}"`) ? "vatsim" : null;
}

/**
 * Fetches currently flying company (VA) pilots from phpVMS v7's native /api/acars endpoint.
 */
export async function fetchCompanyTraffic(
  apiBaseUrl: string,
  apiKey: string,
  excludeCallsign?: string | OwnTrafficIdentity,
): Promise<OnlineTrafficPilot[]> {
  const base = apiBaseUrl.trim().replace(/\/+$/, "");
  if (!base) return [];
  const root = base.replace(/\/api\/v1\/acars$/i, "").replace(/\/api$/i, "");
  const url = `${root}/api/acars`;
  const headers: Record<string, string> = {};
  if (apiKey.trim()) {
    headers["X-API-Key"] = apiKey.trim();
  }

  const text = await fetchJsonText(url, headers);
  if (!text) return [];

  try {
    const json = JSON.parse(text) as {
      data?: Array<{
        id?:string;
        user_id?:number;
        pirep_id?:string;
        pirep?:{id?:string;user_id?:number;user?:{id?:number};callsign?:string;flight_number?:string};
        callsign?:string;
        ident?: string;
        flight_number?: string;
        dpt_airport_id?: string;
        arr_airport_id?: string;
        user?: { id?:number;name?: string };
        aircraft?: { icao?: string; registration?: string };
        position?: {
          lat?: number;
          lon?: number;
          heading?: number;
          altitude?: number;
          gs?: number;
        } | null;
      }>;
    };
    const identity=typeof excludeCallsign==='string'?{callsigns:[excludeCallsign]}:excludeCallsign;
    const out: OnlineTrafficPilot[] = [];

    for (const p of json.data ?? []) {
      const pos = p.position;
      if (!pos) continue;
      const lat = Number(pos.lat);
      const lon = Number(pos.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) continue;
      const cs = String(p.ident || p.flight_number || "VA").trim().toUpperCase();
      if (isOwnTraffic(p,identity)) continue;
      out.push({
        callsign: cs,
        pilotName: p.user?.name,
        lat,
        lon,
        heading: Number(pos.heading) || 0,
        altitudeFt: Math.round(Number(pos.altitude) || 0),
        gsKt: Math.round(Number(pos.gs) || 0),
        aircraft: p.aircraft?.icao ?? "",
        dep: (p.dpt_airport_id ?? "").toUpperCase(),
        arr: (p.arr_airport_id ?? "").toUpperCase(),
        source: "company",
      });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Fetches nearby online VATSIM pilots within radiusNm of the given center coordinate.
 */
export async function fetchOnlineTraffic(
  centerLat: number,
  centerLon: number,
  radiusNm = 350,
  excludeCallsign?: string,
): Promise<OnlineTrafficPilot[]> {
  const text = await fetchJsonText("https://data.vatsim.net/v3/vatsim-data.json");
  if (!text) return [];
  try {
    const data = JSON.parse(text) as {
      pilots?: Array<{
        callsign?: string;
        latitude?: number;
        longitude?: number;
        heading?: number;
        altitude?: number;
        groundspeed?: number;
        flight_plan?: { aircraft_short?: string; departure?: string; arrival?: string } | null;
      }>;
    };
    const skip = (excludeCallsign ?? "").trim().toUpperCase();
    const cosLat = Math.cos((centerLat * Math.PI) / 180);
    const matches: Array<{ pilot: OnlineTrafficPilot; distSq: number }> = [];

    for (const p of data.pilots ?? []) {
      const cs = (p.callsign ?? "").trim().toUpperCase();
      if (!cs || cs === skip) continue;
      const lat = Number(p.latitude);
      const lon = Number(p.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const dLatNm = (lat - centerLat) * 60;
      const dLonNm = (lon - centerLon) * 60 * cosLat;
      const distSq = dLatNm * dLatNm + dLonNm * dLonNm;
      if (distSq > radiusNm * radiusNm) continue;
      matches.push({
        distSq,
        pilot: {
          callsign: cs,
          lat,
          lon,
          heading: Number(p.heading) || 0,
          altitudeFt: Math.round(Number(p.altitude) || 0),
          gsKt: Math.round(Number(p.groundspeed) || 0),
          aircraft: p.flight_plan?.aircraft_short ?? "",
          dep: p.flight_plan?.departure ?? "",
          arr: p.flight_plan?.arrival ?? "",
          source: "vatsim",
        },
      });
    }

    matches.sort((a, b) => a.distSq - b.distSq);
    return matches.slice(0, 75).map((m) => m.pilot);
  } catch {
    return [];
  }
}

/**
 * Fetches the latest free global precipitation radar tile template from RainViewer (no API key required).
 */
export async function fetchRainViewerTileUrl(): Promise<string | null> {
  const text = await fetchJsonText("https://api.rainviewer.com/public/weather-maps.json");
  if (!text) return null;
  try {
    const json = JSON.parse(text) as {
      host?: string;
      radar?: { past?: Array<{ path?: string }>; nowcast?: Array<{ path?: string }> };
    };
    const host = json.host || "https://tilecache.rainviewer.com";
    const past = json.radar?.past ?? [];
    const latestPath = past[past.length - 1]?.path;
    if (!latestPath) return null;
    // Color scheme 6 = NEXRAD aviation green/yellow/red/magenta precipitation radar
    return `${host}${latestPath}/256/{z}/{x}/{y}/6/1_1.png`;
  } catch {
    return null;
  }
}
