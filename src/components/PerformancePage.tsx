import { useEffect, useMemo, useState } from "react";
import { Activity, Map as MapIcon } from "lucide-react";
import type { ActiveDispatch, DepartureMetrics, SimSnapshot, FlightPhase, OooiTimes } from "../types/acars";
import { routePoints } from "../services/routeGeometry";
import { calculate, sampleHistory, type Observation } from "../services/performance";
import { VerticalProfile } from "./VerticalProfile";

type Data = ReturnType<typeof calculate>;
const unit = (n: number | null | undefined, u: string) =>
  n == null || !Number.isFinite(n) ? "—" : Math.round(n).toLocaleString("en-US") + " " + u;
const kg = (n: number | null) => unit(n, "kg");
const utc = (n: number | null) =>
  n == null || !Number.isFinite(n) ? "—" : new Date(n).toISOString().slice(11, 16) + " Z";
const delta = (a: number | null, b: number | null) =>
  a == null || b == null ? "—" : (a > b ? "+" : "") + kg(a - b);
const tod = (d: Data) => (d.descent == null ? "—" : d.descent <= 0 ? "Passed" : unit(d.descent, "NM"));

export function usePerformance(
  dispatch: ActiveDispatch | null,
  sim: SimSnapshot,
  phase: FlightPhase,
  active: boolean,
  oooi: OooiTimes,
  dep: DepartureMetrics | null,
) {
  const points = useMemo(() => (dispatch ? routePoints(dispatch) : []), [dispatch]);
  const scope = [dispatch?.flight_id, dispatch?.bid_id, dispatch?.simbrief.ofp_id, active, oooi.out_utc].join(
    "|",
  );
  const [series, setSeries] = useState<{ scope: string; rows: Observation[] }>({ scope, rows: [] });
  const history = scope === series.scope ? series.rows : [];
  const now = Date.now();
  const data = calculate(dispatch, sim, phase, active, dep, points, history, now);
  useEffect(() => {
    setSeries((prev) => {
      const old = prev.scope === scope ? prev.rows : [];
      const rows = active ? sampleHistory(old, sim, Date.now(), data.along) : old;
      return rows === prev.rows && prev.scope === scope ? prev : { scope, rows };
    });
  }, [scope, sim, active, data.along]);
  return data;
}

type Props = { data: Data; sim: SimSnapshot; phase: FlightPhase; dispatch: ActiveDispatch | null };
export function PhaseReadings({ data: d, sim, phase, dispatch, open,landing }: Props & { open: () => void;landing?:import("../types/acars").LandingMetrics|null }) {
  const reading=(k:keyof SimSnapshot,u:string)=>sim.metric_availability?.[k]===false?"—":unit(sim[k] as number,u);
  const plan = dispatch?.simbrief;
  const wind =
    sim.metric_availability?.wind_dir_deg!==false && sim.metric_availability?.wind_speed_kt!==false && Number.isFinite(sim.wind_dir_deg) && sim.wind_dir_deg != null && sim.wind_speed_kt != null
      ? Math.round(sim.wind_dir_deg) + "° / " + unit(sim.wind_speed_kt, "kt")
      : "—";
  const gs = reading("gs_kt", "kt"),
    alt = reading("altitude_msl_ft", "ft"),
    vs = reading("vs_fpm", "ft/min");
  const config = sim.metric_availability?.gear_down===false||sim.gear_down == null ? "—" : sim.gear_down ? "Down" : "Up";
  let readings = [
    ["Altitude", alt],
    ["Groundspeed", gs],
    ["Vertical speed", vs],
  ];
  if (!sim.connected)
    readings = [
      ["Simulator", "Reconnecting…"],
      ["Phase", phase.replace("_", " ")],
      ["Live data", "Waiting"],
    ];
  else
    switch (phase) {
      case "boarding":
        readings = [
          ["On board", kg(d.fuel)],
          ["Planned block", kg(d.plannedBlock)],
          ["Departure", plan?.departure_rwy || "—"],
        ];
        break;
      case "pushback":
      case "taxi_out":
      case "taxi_in":
        readings = [
          ["Taxi speed", gs],
          ["Heading", reading("heading_true", "°T")],
          ["Wind", wind],
        ];
        break;
      case "takeoff":
        readings = [
          ["Airspeed", reading("ias_kt", "kt")],
          ["Planned VR", unit(plan?.vr_kt, "kt")],
          ["Pitch", reading("pitch_deg", "°")],
          ["Runway · wind", (plan?.departure_rwy||"—")+" · "+wind],
        ];
        break;
      case "cruise":
        readings = [
          ["ETA", utc(d.eta)],
          ["Est. landing fuel", kg(d.predicted)],
          ["To descent", tod(d)],
        ];
        break;
      case "descent":
        readings = [
          ["Altitude", alt],
          ["Vertical speed", vs],
          ["STAR", plan?.star || "—"],
        ];
        break;
      case "approach":
        readings = [
          ["Height", reading("altitude_agl_ft", "ft")],
          ["Gear", config],
          ["Vertical speed", vs],
        ];
        break;
      case "landing":
        readings = [
          [landing?.runway?"Detected runway":"Planned runway", landing?.runway || plan?.arrival_rwy || "—"],
          ["Touchdown",unit(landing?.touchdown_vs_fpm,"fpm")],
          ["Groundspeed", gs],
          ["Wind", wind],
        ];
        break;
      case "shutdown":
        readings = [
          ["Fuel used", kg(d.used)],
          ["Remaining", kg(d.fuel)],
          ["Parking brake", sim.metric_availability?.parking_brake===false||typeof sim.parking_brake!=="boolean"?"—":sim.parking_brake ? "Set" : "Off"],
        ];
        break;
    }
  return (
    <>
      {readings.map(([label, value]) => (
        <div key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
      <button type="button" className="perf-link" onClick={open}>
        <Activity size={16} />
        {d.flags[0] ?? d.deviations[0] ?? "Performance"}
      </button>
    </>
  );
}

export function PerformancePage({
  data: d,
  sim,
  dispatch,
  active,
  phase,
  demo,
  onMap,
}: Props & { demo: boolean; active: boolean; onMap: () => void }) {
  if (!dispatch)
    return (
      <section className="perf-page">
        <h2>Performance</h2>
        <p>Select a flight to compare the flight plan with simulator readings.</p>
      </section>
    );
  const deltaMin =
    d.diff == null
      ? "—"
      : d.diff === 0
        ? "On time"
        : Math.abs(d.diff) + " min " + (d.diff > 0 ? "late" : "early");
  const minutes=dispatch.simbrief.loadsheet?.ete_min;
  const plannedRate=minutes && minutes>0 && d.plannedTrip!=null ? d.plannedTrip*60/minutes : null;
  const rows = [
    ["Fuel on board", kg(d.fuel), "Block " + kg(d.plannedBlock)],
    ["Since block off", kg(d.used), "Planned trip " + kg(d.plannedTrip)],
    ["Track offset",unit(d.crossTrack,"NM"),"Recorded navlog route"],
    ["Cruise deviation",d.altitudeError===null?"—":(d.altitudeError>0?"+":"")+unit(d.altitudeError,"ft"),"Estimated between planned fixes"],
    ["Recent burn", unit(d.burn, "kg/h"), plannedRate!=null ? "Plan avg " + unit(plannedRate,"kg/h") + (d.burn==null?"":" · Δ "+(d.burn>plannedRate?"+":"")+unit(d.burn-plannedRate,"kg/h")) : "Last 1–3 minutes"],
    [
      "Est. landing fuel",
      kg(d.predicted),
      "Plan " + kg(d.plannedArrival) + " · Δ " + delta(d.predicted, d.plannedArrival),
    ],
    ["Est. landing weight", kg(d.weight), "Plan " + kg(d.plannedWeight)],
    ["To descent", tod(d), d.plannedDescent ? "SimBrief TOD" : "3 NM per 1,000 ft estimate"],
  ];
  const status = !active
    ? "Preflight"
    : !sim.connected
      ? "Simulator offline"
      : sim.is_paused
        ? "Paused"
        : (sim.sim_rate ?? 1) !== 1
          ? "Time acceleration"
          : d.offCourse
            ? "Outside route corridor"
            : phase.replaceAll("_", " ");
  return (
    <section className="perf-page tabular">
      <header>
        <div>
          <h2>Performance</h2>
          <span>
            {demo ? "Demo · " : ""}
            {dispatch.callsign} · {status}
          </span>
        </div>
        <button type="button" className="efb-pill-btn" onClick={onMap}>
          <MapIcon size={16} /> Route map
        </button>
      </header>
      {d.deviations.length>0&&<strong role="status">{d.deviations.join(" · ")}</strong>}
      <div className="perf-strip">
        <div>
          <span>
            {dispatch.departure.icao} → {dispatch.arrival.icao}
          </span>
          <b>{unit(d.remaining, "NM")}</b>
          <small>{d.direct ? "Direct remaining" : "Route remaining"}</small>
        </div>
        <div>
          <span>Estimated arrival</span>
          <b>{utc(d.eta)}</b>
          <small>At current groundspeed</small>
        </div>
        <div>
          <span>Scheduled arrival</span>
          <b>{utc(Date.parse(dispatch.simbrief.loadsheet?.sta_utc ?? ""))}</b>
          <small>{deltaMin}</small>
        </div>
      </div>
      <div className="perf-grid">
        {rows.map(([label, value, note]) => (
          <div key={label}>
            <span>{label}</span>
            <b>{value}</b>
            <small>{note}</small>
          </div>
        ))}
      </div>
      {d.predicted != null && d.reserve != null && d.predicted < d.reserve && (
        <strong role="status">Estimated arrival fuel below planned reserve ({kg(d.reserve)})</strong>
      )}
      {active && sim.connected && !d.approach && (sim.stall_warning || sim.overspeed_warning) && <strong role="status">{dispatch.aircraft?.icao} · Simulator warning · {[sim.stall_warning && "Stall",sim.overspeed_warning && "Overspeed"].filter(Boolean).join(" · ")}</strong>}
      {(!active || ["boarding","pushback","taxi_out","takeoff"].includes(phase)) && [dispatch.simbrief.v1_kt,dispatch.simbrief.vr_kt,dispatch.simbrief.v2_kt].some(v=>v && v>0) && <div>SimBrief · {dispatch.aircraft?.registration} · V1 {unit(dispatch.simbrief.v1_kt ?? null,"kt")} · VR {unit(dispatch.simbrief.vr_kt ?? null,"kt")} · V2 {unit(dispatch.simbrief.v2_kt ?? null,"kt")}</div>}
      {d.approach && (
        <div role="status">
          <b>Final 1,000 ft · </b>
          {d.flags.join(" · ") || (d.missing?.length?"Partial monitoring":"No tracked warning")} {d.missing?.length>0 && <small>Unavailable · {d.missing.join(", ")}</small>}
          <small> Sink, bank, gear and simulator warnings only</small>
        </div>
      )}
      <div className="perf-profile">
        <VerticalProfile sim={sim} dispatch={dispatch} isDemo={demo} history={d.history} />
      </div>
      <p>
        Solid blue · recorded this session. Dashed · planned · Estimates use the remaining route and current speed. Landing weight
        uses planned zero-fuel weight. Forecasts pause on the ground, off route or outside 1× simulation. For
        simulation only.
      </p>
    </section>
  );
}
