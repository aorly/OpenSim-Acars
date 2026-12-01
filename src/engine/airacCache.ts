export interface AiracAirport {
  icao: string;
  name: string;
  lat: number;
  lon: number;
  elev_ft: number;
}

export interface LocalAiracPack {
  cycle: string;
  generated_at: string;
  source: string;
  airports: AiracAirport[];
}

const AIRAC_STORAGE_KEY = "jgo_acars_airac_pack_v1";

/**
 * Loads cached AIRAC pack from local storage for instant offline map rendering.
 */
export function loadCachedAiracPack(): LocalAiracPack | null {
  try {
    const raw = localStorage.getItem(AIRAC_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as LocalAiracPack) : null;
  } catch {
    return null;
  }
}

export function saveCachedAiracPack(pack: LocalAiracPack): void {
  try {
    localStorage.setItem(AIRAC_STORAGE_KEY, JSON.stringify(pack));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Fetches and decompresses the per-cycle gzipped AIRAC pack from the JGO API
 * (only when the server's cycle differs from the local cache).
 */
export async function syncAiracPackIfNeeded(
  cycle: string,
  packUrl: string | null,
  apiKey: string,
): Promise<LocalAiracPack | null> {
  const cached = loadCachedAiracPack();
  if (cached && cached.cycle === cycle) {
    return cached;
  }
  if (!packUrl) {
    return cached;
  }

  try {
    const res = await fetch(packUrl, {
      headers: {
        "X-API-Key": apiKey,
        "X-ACARS-Version": "0.3.0",
      },
    });
    if (!res.ok) return cached;

    let text: string;
    if (typeof DecompressionStream !== "undefined" && res.body) {
      const ds = new DecompressionStream("gzip");
      const decompressed = res.body.pipeThrough(ds);
      text = await new Response(decompressed).text();
    } else {
      text = await res.text();
    }

    const parsed = JSON.parse(text) as LocalAiracPack;
    saveCachedAiracPack(parsed);
    return parsed;
  } catch {
    return cached;
  }
}
