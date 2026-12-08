import { ArrowRight } from "lucide-react";
import type { ActiveDispatch } from "../types/acars";

export function Airframe({ flight, stand }: { flight: ActiveDispatch; stand: string | null }) {
  return <section className="airframe" aria-label="Aircraft">
    <span>{flight.aircraft?.icao || "Aircraft"}</span>
    <strong>{flight.aircraft?.registration || "Unassigned"}</strong>
    <span>Stand</span>
    <b>{stand?.split("·").pop()?.trim() || "—"}</b>
  </section>;
}

export function Sector({ flight }: { flight: ActiveDispatch }) {
  const { departure, arrival, simbrief } = flight;
  const { loadsheet, planned_flight_time_min: minutes, cruise_fl } = simbrief;
  const time = (value?: string | null) => value ? value + " UTC" : "—";
  return <section className="sector" aria-label="Planned route">
    <div className="sector-airports">
      <div><strong>{departure.icao}</strong><span title={departure.name}>{departure.name}</span></div>
      <ArrowRight size={26} aria-hidden="true"/>
      <div><strong>{arrival.icao}</strong><span title={arrival.name}>{arrival.name}</span></div>
    </div>
    <dl>
      <div><dt>Departure</dt><dd>{time(loadsheet?.std_utc)}</dd></div>
      <div><dt>Arrival</dt><dd>{time(loadsheet?.sta_utc)}</dd></div>
      <div><dt>Flight time</dt><dd>{minutes ? (minutes >= 60 ? Math.floor(minutes/60) + "h " : "") + minutes%60 + " min" : "—"}</dd></div>
      <div><dt>Cruise</dt><dd>{cruise_fl ? "FL" + cruise_fl : "—"}</dd></div>
    </dl>
  </section>;
}
