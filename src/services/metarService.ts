export interface MetarEntry {
  icao: string;
  raw: string;
  taf?: string;
  tafSource?: "aviationweather" | "simbrief" | "unavailable";
  fetchedAt: string;
  source?: "vatsim" | "simbrief" | "unavailable";
}

export interface DecodedMetar {
  flightCategory: "VFR" | "MVFR" | "IFR" | "LIFR" | "UNK";
  wind: string;
  visibility: string;
  clouds: string;
  tempDew: string;
  qnh: string;
}

export function decodeMetar(raw: string): DecodedMetar {
  const windMatch=raw.match(/\b(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?(KT|MPS|KMH)\b/);
  const wind=windMatch ? `${windMatch[1] === "VRB" ? "Variable" : `${windMatch[1]}°`} at ${Number(windMatch[2])} ${windMatch[4] === "KT" ? "kt" : windMatch[4].toLowerCase()}${windMatch[3] ? ` · gust ${Number(windMatch[3])}` : ""}` : "Not reported";
  const cavok=/\bCAVOK\b/.test(raw);
  const visSm=raw.match(/\b([MP]?)(\d+\s+\d+\/\d+|\d+\/\d+|\d+)SM\b/);
  const visM=raw.match(/\b(\d{4})(?:[NSEW]{1,2})?\b/);
  let visKm: number|null=null, visibility="Not reported";
  if(cavok) { visKm=10;visibility="10+ km · CAVOK"; }
  else if(visSm) {
    const sm=visSm[2].split(/\s+/).reduce((sum,part)=>{const fraction=part.split("/");return sum+(fraction.length===2 ? Number(fraction[0])/Number(fraction[1]) : Number(part));},0);
    visKm=sm*1.609344; visibility=`${visSm[1] === "M" ? "Less than " : visSm[1] === "P" ? "More than " : ""}${visSm[2]} SM`;
  } else if(visM) { visKm=visM[1]==="9999" ? 10 : Number(visM[1])/1000;visibility=visM[1]==="9999" ? "10+ km" : `${visKm.toFixed(1)} km`; }
  const matches=[...raw.matchAll(/\b(FEW|SCT|BKN|OVC|VV)(\d{3})\b/g)];
  const skyKnown=cavok || matches.length>0 || /\b(NSC|NCD|SKC|CLR)\b/.test(raw);
  const ceiling=Math.min(Infinity,...matches.filter(m=>["BKN","OVC","VV"].includes(m[1])).map(m=>Number(m[2])*100));
  const clouds=cavok ? "CAVOK" : matches.length ? matches.map(m=>`${m[1]} ${(Number(m[2])*100).toLocaleString()} ft`).join(" · ") : /\b(NSC|NCD|SKC|CLR)\b/.test(raw) ? "No significant cloud reported" : "Not reported";
  const temp=raw.match(/\b(M?\d{2})\/(M?\d{2})\b/);
  const temperature=(value:string)=>`${value.startsWith("M") ? "−" : ""}${Number(value.replace("M",""))}°C`;
  const qnh=parseMetarQnhHpa(raw);
  let flightCategory:DecodedMetar["flightCategory"]="UNK";
  if(visKm!==null && skyKnown) flightCategory=ceiling<500 || visKm<1.6 ? "LIFR" : ceiling<1000 || visKm<4.8 ? "IFR" : ceiling<=3000 || visKm<=8 ? "MVFR" : "VFR";
  return {flightCategory,wind,visibility,clouds,tempDew:temp?`${temperature(temp[1])} / ${temperature(temp[2])}`:"Not reported",qnh:qnh?`${qnh} hPa`:"Not reported"};
}

/**
 * Fetches live METAR text for departure, arrival, and alternate airports via VATSIM METAR API
 * (fast, free, CORS-friendly, no API key required).
 */
export function parseMetarQnhHpa(raw: string): number | null {
  const qMatch = raw.match(/\bQ(\d{4})\b/);
  if (qMatch) {
    return parseInt(qMatch[1], 10);
  }
  const aMatch = raw.match(/\bA(\d{4})\b/);
  if (aMatch) {
    const inHg = parseInt(aMatch[1], 10) / 100;
    return Math.round(inHg * 33.8639);
  }
  return null;
}

async function fetchTextDirect(url: string): Promise<string | null> {
  try {
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      const { invoke } = await import("@tauri-apps/api/core");
      const res = await invoke<{ status: number; body: string }>("native_http_request", {
        req: { url, method: "GET", headers: {}, body: null },
      });
      if (res.status >= 200 && res.status < 300) {
        return res.body.trim();
      }
      return null;
    }
    const target=import.meta.env?.DEV&&url.startsWith("https://aviationweather.gov/")?"/awc-weather"+new URL(url).pathname+new URL(url).search:url;
    const res = await fetch(target,{signal:AbortSignal.timeout(20000)});
    if (!res.ok) return null;
    return (await res.text()).trim();
  } catch {
    return null;
  }
}

export async function fetchMetars(
  icaos: string[],
  fallbackWeather?: {
    orig?: { icao: string; metar?: string | null; taf?: string | null };
    dest?: { icao: string; metar?: string | null; taf?: string | null };
    altn?: { icao: string; metar?: string | null; taf?: string | null };
  },
): Promise<MetarEntry[]> {
  const unique = Array.from(new Set(icaos.map((c) => c.trim().toUpperCase()).filter(Boolean)));
  if (unique.length === 0) return [];

  const fbMap = new Map<string, { metar?: string | null; taf?: string | null }>();
  [fallbackWeather?.orig, fallbackWeather?.dest, fallbackWeather?.altn].forEach((entry) => {
    if (entry?.icao) fbMap.set(entry.icao.toUpperCase(), entry);
  });

  const now = new Date().toISOString();
  const results = await Promise.all(
    unique.map(async (icao) => {
      const fb = fbMap.get(icao);
      const [liveMetar, liveTaf] = await Promise.all([
        fetchTextDirect(`https://metar.vatsim.net/metar.php?id=${encodeURIComponent(icao)}`),
        fetchTextDirect(`https://aviationweather.gov/api/data/taf?ids=${encodeURIComponent(icao)}&format=raw`),
      ]);
      const source: MetarEntry["source"] = liveMetar ? "vatsim" : fb?.metar ? "simbrief" : "unavailable";
      return {
        icao,
        source,
        raw: liveMetar || fb?.metar || "No METAR reported",
        taf: liveTaf || fb?.taf || undefined,
        tafSource: liveTaf ? "aviationweather" as const : fb?.taf ? "simbrief" as const : "unavailable" as const,
        fetchedAt: now,
      };
    }),
  );

  return results;
}
