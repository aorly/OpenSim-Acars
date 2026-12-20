import type { ActiveDispatch, SimSnapshot, DepartureMetrics, FlightPhase } from "../types/acars";
import { projectRoute, type RoutePoint } from "./routeGeometry";

export interface Observation {
  time: number;
  nm: number;
  ft: number;
  fuel: number;
  breakBefore: boolean;
}
export function sampleHistory(history: Observation[], snap: SimSnapshot, now: number, along: number | null) {
  const last = history.at(-1);
  if (
    !snap.connected ||
    snap.is_paused || snap.is_slew || snap.on_ground!==false ||
    ["lat","lon","altitude_msl_ft","fuel_kg","on_ground","sim_rate"].some(k=>snap.metric_availability?.[k]===false) ||
    !Number.isFinite(along) || snap.fuel_kg<0 ||
    snap.sim_rate !== 1 ||
    along === null ||
    !Number.isFinite(snap.altitude_msl_ft) ||
    !Number.isFinite(snap.fuel_kg)
  )
    return history;
  if (last && now - last.time < 5000) return history;
  const split =
    !!last &&
    (now - last.time > 15000 ||
      along < last.nm - 1 ||
      Math.abs(along - last.nm) > 5 ||
      snap.fuel_kg - last.fuel > 10);
  // Retain full-sector history at 5s resolution for up to 24h.
  return [
    ...history.slice(-17279),
    { time: now, nm: along, ft: snap.altitude_msl_ft, fuel: snap.fuel_kg, breakBefore: split },
  ];
}
export function measuredRate(history: Observation[], now: number) {
  const last = history.at(-1);
  if (!last || now - last.time > 15000) return null;
  let first = last;
  for (let i = history.length - 1; i > 0; i--) {
    if (history[i].breakBefore || last.time - history[i - 1].time > 180000) break;
    first = history[i - 1];
  }
  const elapsed = (last.time - first.time) / 3600000;
  return elapsed >= 1 / 60 && first.fuel > last.fuel ? (first.fuel - last.fuel) / elapsed : null;
}
export function calculate(
  dispatch: ActiveDispatch | null,
  sim: SimSnapshot,
  phase: FlightPhase,
  active: boolean,
  metrics: DepartureMetrics | null,
  points: RoutePoint[],
  history: Observation[],
  now: number,
) {
  const sheet = dispatch?.simbrief.loadsheet;
  const kg = (raw?: number | null) =>
    raw == null || !Number.isFinite(raw) ? null : raw * (sheet?.units === "lbs" ? 0.45359237 : 1);
  const known=(k:string)=>sim.metric_availability?.[k]!==false;
  const live = active && sim.connected && !sim.is_slew && known("lat") && known("lon") &&
    Number.isFinite(sim.lat)&&Number.isFinite(sim.lon)&&Math.abs(sim.lat)<=90&&Math.abs(sim.lon)<=180;
  const projection = live ? projectRoute(points, sim, history.at(-1)?.nm) : null;
  const total = points.at(-1)?.distNm ?? 0;
  const along = projection && projection.crossTrackNm <= 10 ? projection.distNm : null;
  const remaining = along == null ? null : Math.max(0, total - along);
  const flying =
    live &&
    sim.on_ground===false && known("on_ground") && known("gs_kt") && known("sim_rate") && Number.isFinite(sim.gs_kt) &&
    !sim.is_paused &&
    sim.sim_rate === 1 &&
    sim.gs_kt >= 60 &&
    phase !== "go_around";
  const hours = flying && remaining !== null ? remaining / sim.gs_kt : null;
  const eta = hours != null ? now + hours * 3600000 : null;
  const scheduled = Date.parse(sheet?.sta_utc ?? "");
  const diff = eta != null && Number.isFinite(scheduled) ? Math.round((eta - scheduled) / 60000) : null;
  const burn = flying && known("fuel_kg") && Number.isFinite(sim.fuel_kg) && sim.fuel_kg>=0 ? measuredRate(history, now) : null;
  const fuel = sim.connected && known("fuel_kg") && Number.isFinite(sim.fuel_kg) && sim.fuel_kg >= 0 ? sim.fuel_kg : null;
  const used =
    live && fuel != null && metrics?.block_off_fuel_kg != null ? metrics.block_off_fuel_kg - fuel : null;
  const predicted = hours != null && fuel != null && burn != null ? fuel - burn * hours : null;
  const zfw = kg(sheet?.est_zfw);
  const weight = predicted != null && predicted >= 0 && zfw != null ? zfw + predicted : null;
  // Compare only the recorded navlog corridor. Airport-to-airport fallbacks have no vertical plan.
  const crossTrack=flying&&points.length>2&&projection?projection.crossTrackNm:null;
  const next=along==null?-1:points.findIndex(p=>p.distNm>=along);
  const a=points[next-1],b=points[next];
  const plannedAltitude=flying&&phase==="cruise"&&along!=null&&next>1&&next<points.length-1
    &&a?.altFt!=null&&b?.altFt!=null&&a.altFt>0&&b.altFt>0&&b.distNm>a.distNm
    ?a.altFt+(b.altFt-a.altFt)*(along-a.distNm)/(b.distNm-a.distNm):null;
  const altitudeError=plannedAltitude!==null&&known("altitude_msl_ft")&&Number.isFinite(sim.altitude_msl_ft)
    ? Math.round(sim.altitude_msl_ft-plannedAltitude):null;
  const deviations:string[]=[];
  if(crossTrack!==null&&crossTrack>5)deviations.push(crossTrack.toFixed(1)+" NM from planned route");
  if(altitudeError!==null&&Math.abs(altitudeError)>=1000)deviations.push(Math.abs(altitudeError).toLocaleString()+" ft "+(altitudeError>0?"above":"below")+" estimated profile");
  const plannedArrival = kg(sheet?.fuel_landing);
  const target = points.find((p) => ["TOD","T/D","T/OD"].includes((p.ident ?? "").toUpperCase()));
  const destination = dispatch?.arrival.elevation_ft;
  const descent =
    remaining == null || !flying || !["climb", "cruise", "descent"].includes(phase)
      ? null
      : target
        ? target.distNm - along!
        : destination != null && known("altitude_msl_ft") && Number.isFinite(sim.altitude_msl_ft)
          ? remaining - (Math.max(0, sim.altitude_msl_ft - destination) / 1000) * 3
          : null;
  const {approach,flags,missing}=finalMonitor(sim,phase,live);
  return {
    along,
    remaining,
    eta,
    diff,
    burn,
    fuel,
    used,
    predicted,
    weight,
    plannedArrival,crossTrack,altitudeError,deviations,
    descent,
    plannedDescent: !!target,
    approach,
    flags,missing,
    plannedBlock: kg(sheet?.fuel_block),
    plannedTrip: kg(sheet?.fuel_trip),
    plannedWeight: kg(sheet?.est_ldw),
    reserve: kg(sheet?.fuel_reserve),
    history,
    direct: points.length <= 2,
    offCourse: projection != null && along === null,
  };
}

export function finalMonitor(sim: SimSnapshot,phase: FlightPhase,active:boolean){
  const flags:string[]=[],missing:string[]=[];
  const known=(key:keyof SimSnapshot)=>sim.metric_availability?.[key]!==false && (typeof sim[key]==="boolean" || Number.isFinite(sim[key]));
  const approach=!!(active && sim.connected && !sim.is_slew && !sim.is_paused && sim.on_ground===false && known("on_ground") && phase==="approach" && known("altitude_agl_ft") && sim.altitude_agl_ft<=1000 && sim.altitude_agl_ft>0);
  if(approach){
    const checks:[keyof SimSnapshot,string,boolean,string][]=[
      ["vs_fpm","sink",sim.vs_fpm < -1000,"Sink > 1,000 ft/min"],
      ["bank_deg","bank",Math.abs(sim.bank_deg)>20,"Bank > 20°"],
      ["gear_down","gear",sim.gear_down===false,"Gear up"],
      ["stall_warning","stall",!!sim.stall_warning,"Stall warning"],
      ["overspeed_warning","overspeed",!!sim.overspeed_warning,"Overspeed"],
    ];
    for(const [key,name,trigger,message] of checks){
      if(!known(key))missing.push(name);
      else if(trigger)flags.push(message);
    }
  }
  return {approach,flags,missing};
}
