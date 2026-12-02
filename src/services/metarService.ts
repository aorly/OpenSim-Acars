export interface MetarEntry {
  icao: string;
  raw: string;
  taf?: string;
  fetchedAt: string;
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
  const windMatch = raw.match(/\b(VRB|\d{3})(\d{2,3})(G(\d{2,3}))?KT\b/);
  const wind = windMatch
    ? `${windMatch[1] === "VRB" ? "Variable" : `${windMatch[1]}°`} at ${parseInt(windMatch[2], 10)} kt${windMatch[4] ? ` (gust ${parseInt(windMatch[4], 10)} kt)` : ""}`
    : "Calm / N/A";

  const cavok = /\bCAVOK\b/.test(raw);
  const visM = raw.match(/\b(\d{4})\b/);
  const visSm = raw.match(/\b(\d+(?:\/\d+)?|\d+\s+\d+\/\d+)SM\b/);
  let visKm = 10;
  let visibility = "10+ km";
  if (cavok) {
    visibility = "10+ km (CAVOK)";
    visKm = 10;
  } else if (visSm) {
    visibility = `${visSm[1]} SM`;
    const num = parseFloat(visSm[1]);
    if (!Number.isNaN(num)) visKm = num * 1.609;
  } else if (visM && visM[1] !== "9999") {
    const m = parseInt(visM[1], 10);
    visKm = m / 1000;
    visibility = m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`;
  } else if (visM && visM[1] === "9999") {
    visibility = "10+ km";
    visKm = 10;
  }

  const cloudMatches = Array.from(raw.matchAll(/\b(FEW|SCT|BKN|OVC|VV)(\d{3})\b/g));
  let ceilingFt = 99999;
  const cloudParts = cloudMatches.map((m) => {
    const ft = parseInt(m[2], 10) * 100;
    if ((m[1] === "BKN" || m[1] === "OVC" || m[1] === "VV") && ft < ceilingFt) {
      ceilingFt = ft;
    }
    return `${m[1]} ${ft.toLocaleString()} ft`;
  });
  const clouds = cavok ? "Clear (CAVOK)" : cloudParts.length > 0 ? cloudParts.join(" · ") : "Clear / NSC";

  const tempMatch = raw.match(/\b(M?\d{2})\/(M?\d{2})\b/);
  const fmtT = (s: string) => (s.startsWith("M") ? `-${parseInt(s.slice(1), 10)}°C` : `${parseInt(s, 10)}°C`);
  const tempDew = tempMatch ? `${fmtT(tempMatch[1])} / Dew ${fmtT(tempMatch[2])}` : "N/A";

  const qnhHpa = parseMetarQnhHpa(raw);
  const qnh = qnhHpa ? `${qnhHpa} hPa` : "N/A";

  let flightCategory: DecodedMetar["flightCategory"] = "VFR";
  if (!raw || raw.includes("unavailable") || raw.includes("offline")) {
    flightCategory = "UNK";
  } else if (ceilingFt < 500 || visKm < 1.6) {
    flightCategory = "LIFR";
  } else if (ceilingFt < 1000 || visKm < 4.8) {
    flightCategory = "IFR";
  } else if (ceilingFt <= 3000 || visKm <= 8.0) {
    flightCategory = "MVFR";
  }

  return { flightCategory, wind, visibility, clouds, tempDew, qnh };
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
    const res = await fetch(url);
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
        fetchTextDirect(`https://aviationweather.gov/api/data/taf?ids=${encodeURIComponent(icao)}`),
      ]);
      return {
        icao,
        raw: liveMetar || fb?.metar || "No METAR reported",
        taf: liveTaf || fb?.taf || undefined,
        fetchedAt: now,
      };
    }),
  );

  return results;
}
