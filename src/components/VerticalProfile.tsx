import { useEffect, useMemo, useState } from "react";
import { haversineNm } from "../engine/flightEngine";
import type { ActiveDispatch, SimSnapshot } from "../types/acars";

interface VerticalProfileProps {
  dispatch: ActiveDispatch;
  sim: SimSnapshot;
}

interface ProfilePoint {
  distNm: number;
  lat: number;
  lon: number;
  altFt: number;
  moraFt: number | null;
  ident?: string;
}

async function fetchTerrainElevationsFt(points: Array<{ lat: number; lon: number }>): Promise<number[]> {
  if (points.length === 0) return [];
  const lats = points.map((p) => p.lat.toFixed(4)).join(",");
  const lons = points.map((p) => p.lon.toFixed(4)).join(",");
  const url = `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`;
  try {
    let text: string;
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
      const { invoke } = await import("@tauri-apps/api/core");
      const res = await invoke<{ status: number; body: string }>("native_http_request", {
        req: { url, method: "GET", headers: { Accept: "application/json" }, body: null },
      });
      if (res.status < 200 || res.status >= 300) return [];
      text = res.body;
    } else {
      const res = await fetch(url);
      if (!res.ok) return [];
      text = await res.text();
    }
    const json = JSON.parse(text) as { elevation?: number[] };
    return (json.elevation ?? []).map((m) => Math.max(0, Math.round(Number(m || 0) * 3.28084)));
  } catch {
    return [];
  }
}

export function VerticalProfile({ dispatch, sim }: VerticalProfileProps) {
  const [terrainFt, setTerrainFt] = useState<number[]>([]);

  const profile = useMemo(() => {
    const depLat = dispatch.departure.lat;
    const depLon = dispatch.departure.lon;
    const arrLat = dispatch.arrival.lat;
    const arrLon = dispatch.arrival.lon;
    if (depLat == null || depLon == null || arrLat == null || arrLon == null) {
      return { pts: [] as ProfilePoint[], totalNm: 0, maxAltFt: 40000 };
    }

    const cruiseFt = (dispatch.simbrief.cruise_fl ?? 320) * 100;
    const rawPts: Array<{ lat: number; lon: number; altFt: number | null; moraFt: number | null; ident?: string }> = [
      { lat: depLat, lon: depLon, altFt: dispatch.departure.elevation_ft ?? 0, moraFt: null, ident: dispatch.departure.icao },
      ...(dispatch.simbrief.waypoints ?? []).map((w) => ({
        lat: w.lat,
        lon: w.lon,
        altFt: w.altitude_ft ?? null,
        moraFt: w.mora_ft ?? null,
        ident: w.ident,
      })),
      { lat: arrLat, lon: arrLon, altFt: dispatch.arrival.elevation_ft ?? 0, moraFt: null, ident: dispatch.arrival.icao },
    ];

    let cumNm = 0;
    const pts: ProfilePoint[] = [];
    for (let i = 0; i < rawPts.length; i++) {
      const cur = rawPts[i];
      if (i > 0) {
        cumNm += haversineNm(rawPts[i - 1].lat, rawPts[i - 1].lon, cur.lat, cur.lon);
      }
      pts.push({
        distNm: cumNm,
        lat: cur.lat,
        lon: cur.lon,
        altFt: cur.altFt ?? cruiseFt,
        moraFt: cur.moraFt,
        ident: cur.ident,
      });
    }

    const totalNm = Math.max(1, cumNm);
    // If waypoints lacked SimBrief altitude_ft, synthesize a clean climb/cruise/descent profile
    const hasRealAlts = (dispatch.simbrief.waypoints ?? []).some((w) => typeof w.altitude_ft === "number" && w.altitude_ft > 0);
    if (!hasRealAlts && pts.length >= 2) {
      for (let i = 1; i < pts.length - 1; i++) {
        const frac = pts[i].distNm / totalNm;
        if (frac < 0.18) {
          pts[i].altFt = Math.round((dispatch.departure.elevation_ft ?? 0) + (cruiseFt - (dispatch.departure.elevation_ft ?? 0)) * (frac / 0.18));
        } else if (frac > 0.78) {
          pts[i].altFt = Math.round((dispatch.arrival.elevation_ft ?? 0) + (cruiseFt - (dispatch.arrival.elevation_ft ?? 0)) * ((1 - frac) / 0.22));
        } else {
          pts[i].altFt = cruiseFt;
        }
      }
    }

    const maxPlanned = Math.max(cruiseFt, ...pts.map((p) => p.altFt), sim.altitude_msl_ft);
    const maxAltFt = Math.max(10000, Math.ceil(maxPlanned / 5000) * 5000 + 2000);
    return { pts, totalNm, maxAltFt };
  }, [dispatch, sim.altitude_msl_ft]);

  // Sample 40 evenly spaced coordinates along the route for real Copernicus 90m terrain elevation
  const terrainSamples = useMemo(() => {
    const { pts, totalNm } = profile;
    if (pts.length < 2 || totalNm <= 0) return [];
    const count = 40;
    const out: Array<{ distNm: number; lat: number; lon: number }> = [];
    for (let k = 0; k < count; k++) {
      const targetNm = (k / (count - 1)) * totalNm;
      let segIdx = 0;
      while (segIdx < pts.length - 2 && pts[segIdx + 1].distNm < targetNm) segIdx++;
      const a = pts[segIdx];
      const b = pts[segIdx + 1];
      const span = Math.max(0.001, b.distNm - a.distNm);
      const t = Math.max(0, Math.min(1, (targetNm - a.distNm) / span));
      out.push({
        distNm: targetNm,
        lat: a.lat + (b.lat - a.lat) * t,
        lon: a.lon + (b.lon - a.lon) * t,
      });
    }
    return out;
  }, [profile]);

  useEffect(() => {
    if (terrainSamples.length === 0) return;
    let cancelled = false;
    void fetchTerrainElevationsFt(terrainSamples).then((elevs) => {
      if (!cancelled && elevs.length === terrainSamples.length) {
        setTerrainFt(elevs);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dispatch.departure.icao, dispatch.arrival.icao, dispatch.simbrief.waypoints?.length]);

  if (profile.pts.length < 2) return null;
  if (!(dispatch.simbrief.waypoints ?? []).some(w => w.altitude_ft != null && w.altitude_ft > 0)) return <div className="vprof-empty"><strong>Vertical profile unavailable</strong><span>Resolved waypoint altitudes were not received with this flight plan.</span></div>;

  const W = 900;
  const H = 148;
  const padL = 44;
  const padR = 18;
  const padT = 22;
  const padB = 18;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOf = (nm: number) => padL + (nm / profile.totalNm) * plotW;
  const yOf = (ft: number) => padT + plotH - (Math.max(0, Math.min(profile.maxAltFt, ft)) / profile.maxAltFt) * plotH;

  const planPath = profile.pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.distNm).toFixed(1)},${yOf(p.altFt).toFixed(1)}`)
    .join(" ");

  const moraPts = profile.pts.filter((p) => typeof p.moraFt === "number" && p.moraFt > 0);
  const moraPath =
    moraPts.length >= 2
      ? moraPts.map((p, i) => `${i === 0 ? "M" : "L"}${xOf(p.distNm).toFixed(1)},${yOf(p.moraFt!).toFixed(1)}`).join(" ")
      : "";

  const terrainArea =
    terrainFt.length === terrainSamples.length && terrainFt.length >= 2
      ? `M${xOf(0).toFixed(1)},${(padT + plotH).toFixed(1)} ` +
        terrainSamples
          .map((s, i) => `L${xOf(s.distNm).toFixed(1)},${yOf(terrainFt[i]).toFixed(1)}`)
          .join(" ") +
        ` L${xOf(profile.totalNm).toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : "";

  // Live aircraft exact along-track projection onto the closest route segment
  let flownNm = 0;
  let bestCrossTrackSq = Infinity;
  const cosLat = Math.cos((sim.lat * Math.PI) / 180);
  for (let i = 0; i < profile.pts.length - 1; i++) {
    const a = profile.pts[i];
    const b = profile.pts[i + 1];
    const ax = (a.lon - sim.lon) * 60 * cosLat;
    const ay = (a.lat - sim.lat) * 60;
    const bx = (b.lon - sim.lon) * 60 * cosLat;
    const by = (b.lat - sim.lat) * 60;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0;
    const px = ax + t * dx;
    const py = ay + t * dy;
    const distSq = px * px + py * py;
    if (distSq < bestCrossTrackSq) {
      bestCrossTrackSq = distSq;
      flownNm = a.distNm + t * (b.distNm - a.distNm);
    }
  }
  const acX = xOf(Math.max(0, Math.min(profile.totalNm, flownNm)));
  const acY = yOf(sim.altitude_msl_ft);

  const labelStep = Math.max(1, Math.ceil(profile.pts.length / 8));
  const flTicks = [10000, 20000, 30000, 40000].filter((f) => f <= profile.maxAltFt);

  return (
    <div className="vprof-wrap tabular">
      <div className="vprof-head">
        <span>
          <strong>Vertical &amp; Terrain Profile</strong> · {Math.round(profile.totalNm)} NM
        </span>
        <span className="muted">
          {terrainArea ? "Terrain: Copernicus 90m DEM" : "Terrain not received"}{moraPath ? " · SimBrief MORA" : ""} · {sim.connected ? `Live FL${Math.round(sim.altitude_msl_ft / 100)}` : "Simulator disconnected"}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="vprof-svg" preserveAspectRatio="none">
        <defs>
          <linearGradient id="vprof-terr" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8f6b47" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#3c2b1d" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="vprof-plan-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7056e8" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#7056e8" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal FL grid */}
        {flTicks.map((ft) => (
          <g key={ft}>
            <line x1={padL} y1={yOf(ft)} x2={W - padR} y2={yOf(ft)} stroke="rgba(167,179,199,0.16)" strokeDasharray="3 4" />
            <text x={padL - 6} y={yOf(ft) + 3} textAnchor="end" fontSize="9" fill="#98a4bc">
              FL{ft / 100}
            </text>
          </g>
        ))}

        {/* Planned profile area + line */}
        <path
          d={`${planPath} L${xOf(profile.totalNm).toFixed(1)},${(padT + plotH).toFixed(1)} L${xOf(0).toFixed(1)},${(padT + plotH).toFixed(1)} Z`}
          fill="url(#vprof-plan-fill)"
        />
        <path d={planPath} fill="none" stroke="var(--pilot-selected-ink)" strokeWidth="2.2" />

        {/* SimBrief MORA clearance line */}
        {moraPath && <path d={moraPath} fill="none" stroke="#ffbf46" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.7" />}

        {/* Real terrain silhouette */}
        {terrainArea && <path d={terrainArea} fill="url(#vprof-terr)" stroke="#c79a6b" strokeWidth="1" />}

        {/* Waypoint vertical ticks & labels */}
        {profile.pts.map((p, idx) => {
          if (idx !== 0 && idx !== profile.pts.length - 1 && idx % labelStep !== 0) return null;
          const x = xOf(p.distNm);
          return (
            <g key={`${p.ident}-${idx}`}>
              <line x1={x} y1={padT} x2={x} y2={padT + plotH} stroke="rgba(167,179,199,0.12)" />
              <text x={x} y={13} textAnchor="middle" fontSize="9" fontWeight="700" fill="#c4b8ff">
                {p.ident}
              </text>
            </g>
          );
        })}

        {/* Live aircraft position */}
        {sim.connected && <circle cx={acX} cy={acY} r="4.5" fill="#84c959" stroke="#0d131d" strokeWidth="1.8" />}
      </svg>
    </div>
  );
}
