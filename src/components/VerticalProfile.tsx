import { useEffect, useMemo, useState, useRef, useId } from "react";
import {routePoints,projectRoute,interpolate} from "../services/routeGeometry";
import type { ActiveDispatch, SimSnapshot } from "../types/acars";

interface VerticalProfileProps {
  history?: import("../services/performance").Observation[];
  dispatch: ActiveDispatch;
  sim: SimSnapshot;
  isDemo?:boolean;
}

interface ProfilePoint {
  distNm: number;
  lat: number;
  lon: number;
  altFt: number | null;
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
      const res = await fetch(url,{signal:AbortSignal.timeout(20000)});
      if (!res.ok) return [];
      text = await res.text();
    }
    const json = JSON.parse(text) as { elevation?: number[] };
    if(!Array.isArray(json.elevation)||json.elevation.length!==points.length||json.elevation.some(m=>typeof m!=="number"||!Number.isFinite(m)))return [];
    return json.elevation.map(m=>Math.round(m*3.28084));
  } catch {
    return [];
  }
}

export function VerticalProfile({ dispatch, sim,isDemo=false, history=[] }: VerticalProfileProps) {
  const containerRef=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(900);
  const [terrainFt, setTerrainFt] = useState<number[]>([]);

  const liveAltitude=sim.connected&&Number.isFinite(sim.altitude_msl_ft)?sim.altitude_msl_ft:null;
  const gradientId=useId().replaceAll(':','');
  const previous=useRef<{route:string;distance:number}|null>(null);
  const points=useMemo(()=>routePoints(dispatch),[dispatch]);
  useEffect(()=>{const el=containerRef.current;if(!el)return;const observer=new ResizeObserver(()=>setWidth(Math.max(300,el.clientWidth)));observer.observe(el);return()=>observer.disconnect();},[points.length]);
  const routeKey=useMemo(()=>JSON.stringify(points.map(p=>[p.lat,p.lon,p.altFt])),[points]);
  const profile={pts:points,totalNm:Math.max(.001,points.at(-1)?.distNm??0),maxAltFt:Math.max(10000,Math.ceil(Math.max((dispatch.simbrief.cruise_fl??0)*100,...points.map(p=>p.altFt??0),liveAltitude??0)/5000)*5000+2000)};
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
        ...interpolate(a,b,t),
      });
    }
    return out;
  }, [points]);

  useEffect(() => {
    setTerrainFt([]);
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
  }, [terrainSamples]);

  if (profile.pts.length < 2) return null;


  const W = width;
  const H = 148;
  const padL = 44;
  const padR = 18;
  const padT = 22;
  const padB = 18;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOf = (nm: number) => padL + (nm / profile.totalNm) * plotW;
  const yOf = (ft: number) => padT + plotH - (Math.max(0, Math.min(profile.maxAltFt, ft)) / profile.maxAltFt) * plotH;

  let planPath='',drawing=false;
  const hasPlan=(dispatch.simbrief.waypoints??[]).some(w=>typeof w.altitude_ft==='number'&&Number.isFinite(w.altitude_ft));
  for(const p of profile.pts){if(!hasPlan||p.altFt===null){drawing=false;continue;}planPath+=`${drawing?'L':'M'}${xOf(p.distNm).toFixed(1)},${yOf(p.altFt).toFixed(1)} `;drawing=true;}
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

  const projection=liveAltitude!==null?projectRoute(profile.pts,sim,previous.current?.route===routeKey?previous.current.distance:undefined):null;
  if(projection)previous.current={route:routeKey,distance:projection.distNm};
  const acX=xOf(projection?.distNm??0),acY=yOf(sim.altitude_msl_ft);
  const labelStep = Math.max(1, Math.ceil(profile.pts.length / Math.max(2,width/100)));
  const flTicks = [10000, 20000, 30000, 40000].filter((f) => f <= profile.maxAltFt);

  let previousLabelX=-Infinity;
  return (
    <div ref={containerRef} className="vprof-wrap tabular">
      <div className="vprof-head">
        <span>
          <strong>Vertical &amp; Terrain Profile</strong> · {Math.round(profile.totalNm)} NM
        </span>
        <span className="muted">
          {terrainArea ? "Terrain: Copernicus 90m DEM" : "Terrain not received"}{moraPath ? " · SimBrief MORA" : ""} · {sim.connected ? `${isDemo?"Demo":"Live"} ${Math.round(sim.altitude_msl_ft).toLocaleString()} ft MSL` : "Simulator disconnected"}{projection?` · ${projection.distNm.toFixed(1)} / ${profile.totalNm.toFixed(1)} NM · ${projection.crossTrackNm.toFixed(1)} NM off route`:""}{!hasPlan?" · Waypoint altitude profile not supplied":""}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="vprof-svg" preserveAspectRatio="none">
        <defs>
          <linearGradient id={`${gradientId}-terr`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8f6b47" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#3c2b1d" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id={`${gradientId}-plan-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--highlight)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--highlight)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal FL grid */}
        {flTicks.map((ft) => (
          <g key={ft}>
            <line x1={padL} y1={yOf(ft)} x2={W - padR} y2={yOf(ft)} stroke="rgba(167,179,199,0.16)" strokeDasharray="3 4" />
            <text x={padL - 6} y={yOf(ft) + 3} textAnchor="end" fontSize="11" fill="#98a4bc">
              {ft / 1000}k ft
            </text>
          </g>
        ))}

        {planPath&&<path d={planPath} fill="none" stroke="var(--pilot-selected-ink)" strokeDasharray={history.length > 1 ? "6 4" : undefined} strokeWidth="2.2" />}

        {/* SimBrief MORA clearance line */}
        {moraPath && <path d={moraPath} fill="none" stroke="#ffbf46" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.7" />}

        {/* Real terrain silhouette */}
        {terrainArea && <path d={terrainArea} fill={`url(#${gradientId}-terr)`} stroke="#c79a6b" strokeWidth="1" />}

        {/* Waypoint vertical ticks & labels */}
        {profile.pts.map((p, idx) => {
          if (idx !== 0 && idx !== profile.pts.length - 1 && idx % labelStep !== 0) return null;
          const x = xOf(p.distNm),last=idx===profile.pts.length-1;
          if(!last&&(x-previousLabelX<75||x>W-padR-75))return null;
          previousLabelX=x;
          return (
            <g key={`${p.ident}-${idx}`}>
              <line x1={x} y1={padT} x2={x} y2={padT + plotH} stroke="rgba(167,179,199,0.12)" />
              <text x={x} y={13} textAnchor={idx===0?"start":last?"end":"middle"} fontSize="11" fontWeight="700" fill="var(--pilot-ink-muted)">
                {p.ident}
              </text>
            </g>
          );
        })}

        {/* Live aircraft position */}
        {history.length>1&&<path d={history.map((p,i)=>(!i||p.breakBefore?"M":"L")+xOf(p.nm).toFixed(1)+" "+yOf(p.ft).toFixed(1)).join(" ")} fill="none" stroke="var(--perf-track, #199ec8)" strokeWidth="2.5"><title>Recorded altitude · current session</title></path>}
        {projection&&<g><line x1={acX} x2={acX} y1={padT} y2={padT+plotH} stroke="var(--pilot-ink-muted)" strokeDasharray="3 3"/><circle cx={acX} cy={acY} r="5" fill="#84c959" stroke="#0d131d" strokeWidth="1.8"><title>{`${projection.distNm.toFixed(1)} NM along route; ${projection.crossTrackNm.toFixed(1)} NM off route; ${Math.round(sim.altitude_msl_ft)} ft MSL`}</title></circle></g>}
      </svg>
    </div>
  );
}
