export interface MetarEntry {
  icao: string;
  raw: string;
  fetchedAt: string;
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

export async function fetchMetars(icaos: string[]): Promise<MetarEntry[]> {
  const unique = Array.from(new Set(icaos.map((c) => c.trim().toUpperCase()).filter(Boolean)));
  if (unique.length === 0) return [];

  const now = new Date().toISOString();
  const results = await Promise.all(
    unique.map(async (icao) => {
      try {
        const res = await fetch(`https://metar.vatsim.net/metar.php?id=${encodeURIComponent(icao)}`);
        if (!res.ok) {
          return { icao, raw: "METAR unavailable", fetchedAt: now };
        }
        const text = (await res.text()).trim();
        return {
          icao,
          raw: text || "No METAR reported",
          fetchedAt: now,
        };
      } catch {
        return { icao, raw: "Could not fetch METAR (offline)", fetchedAt: now };
      }
    }),
  );

  return results;
}
