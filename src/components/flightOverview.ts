import type { FlightPhase } from "../types/acars";

export function overviewContext(phase: FlightPhase, active: boolean) {
  if (!active || ["boarding", "pushback", "taxi_out", "takeoff"].includes(phase)) {
    return { airport: "departure" as const, title: "Departure briefing", task: "Review departure and preflight checks" };
  }
  if (["landing", "taxi_in", "shutdown"].includes(phase)) {
    return { airport: "arrival" as const, title: "Arrival briefing", task: "Review shutdown and recorded block times" };
  }
  return { airport: "arrival" as const, title: "Destination briefing", task: phase === "climb" || phase === "cruise" ? "Review arrival conditions before descent" : "Review approach and arrival checks" };
}

/** METAR observation time is UTC, not the time it was fetched or imported. */
export function metarObservation(raw: string, now = Date.now()) {
  const token = raw.match(/\b(\d{2})(\d{2})(\d{2})Z\b/);
  if (!token) return null;
  const day = Number(token[1]), hour = Number(token[2]), minute = Number(token[3]);
  if (day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const today = new Date(now);
  const candidates = [-1, 0, 1].map(offset => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offset, day, hour, minute)));
  const observed = candidates.filter(date => date.getUTCDate() === day && date.getTime() <= now + 5 * 60000)
    .sort((a, b) => Math.abs(a.getTime() - now) - Math.abs(b.getTime() - now))[0];
  if (!observed || now - observed.getTime() > 36 * 3600000) return null;
  return { iso: observed.toISOString(), stale: now - observed.getTime() > 90 * 60000 };
}
