import type { ActiveDispatch, RunwayEnd, SimSnapshot } from "../types/acars";
import { haversineNm } from "./flightEngine";

export type CheckSeverity = "pass" | "warn" | "block";

export interface PreflightCheckItem {
  id: string;
  label: string;
  detail: string;
  severity: CheckSeverity;
}

export interface PreflightReport {
  items: PreflightCheckItem[];
  canStart: boolean;
  warningCount: number;
  blockerCount: number;
  onRunwayIdent: string | null;
}

function detectOnRunway(lat: number, lon: number, runways: RunwayEnd[]): string | null {
  for (const rw of runways) {
    const cosLat = Math.cos((rw.lat * Math.PI) / 180);
    const mPerDegLat = 111320;
    const mPerDegLon = 111320 * cosLat;

    const rx = (rw.end_lon - rw.lon) * mPerDegLon;
    const ry = (rw.end_lat - rw.lat) * mPerDegLat;
    const rLen = Math.hypot(rx, ry);
    if (rLen < 100) continue;

    const px = (lon - rw.lon) * mPerDegLon;
    const py = (lat - rw.lat) * mPerDegLat;
    const ux = rx / rLen;
    const uy = ry / rLen;

    const along = px * ux + py * uy;
    const cross = Math.abs(px * -uy + py * ux);

    if (along >= -50 && along <= rLen + 50 && cross <= 45) {
      return rw.ident;
    }
  }
  return null;
}

export function evaluatePreflightChecks(
  dispatch: ActiveDispatch,
  sim: SimSnapshot,
  detectedStand: string | null,
  isDemoMode: boolean,
): PreflightReport {
  const items: PreflightCheckItem[] = [];

  // 1. Simulator Connection
  if (isDemoMode) {
    items.push({
      id: "sim",
      label: "Simulator",
      detail: "Demo mode active",
      severity: "pass",
    });
  } else if (sim.connected) {
    items.push({
      id: "sim",
      label: "Simulator",
      detail: sim.simulator,
      severity: "pass",
    });
  } else {
    items.push({
      id: "sim",
      label: "Simulator",
      detail: "Not connected — launch MSFS or X-Plane before starting",
      severity: "block",
    });
  }

  // 2. On Ground & Parked
  if (!sim.on_ground && !isDemoMode) {
    items.push({
      id: "ground",
      label: "Aircraft State",
      detail: "Aircraft is airborne — start tracking on the ground",
      severity: "block",
    });
  } else if (!sim.parking_brake && sim.gs_kt > 1 && !isDemoMode) {
    items.push({
      id: "ground",
      label: "Parking Brake",
      detail: "Aircraft is moving — set parking brake at gate",
      severity: "warn",
    });
  } else {
    items.push({
      id: "ground",
      label: "On Ground",
      detail: sim.parking_brake ? "Parked (brake set)" : "On ground (brake released)",
      severity: sim.parking_brake ? "pass" : "warn",
    });
  }

  // 3. Departure Airport Proximity
  if (dispatch.departure.lat !== null && dispatch.departure.lon !== null && !isDemoMode) {
    const distNm = haversineNm(sim.lat, sim.lon, dispatch.departure.lat, dispatch.departure.lon);
    if (distNm > 10) {
      items.push({
        id: "airport",
        label: "Departure Airport",
        detail: `${distNm.toFixed(1)} NM from ${dispatch.departure.icao} — move to ${dispatch.departure.icao}`,
        severity: "block",
      });
    } else {
      items.push({
        id: "airport",
        label: "Departure Airport",
        detail: `At ${dispatch.departure.icao} (${distNm.toFixed(1)} NM)`,
        severity: "pass",
      });
    }
  }

  // 4. Stand vs Runway Position
  const onRunwayIdent = !isDemoMode
    ? detectOnRunway(sim.lat, sim.lon, dispatch.departure.runways ?? [])
    : null;

  if (onRunwayIdent) {
    items.push({
      id: "position",
      label: "Spawn Position",
      detail: `On Runway ${onRunwayIdent} — starting at a stand/gate is recommended`,
      severity: "warn",
    });
  } else if (detectedStand) {
    items.push({
      id: "position",
      label: "Spawn Position",
      detail: `At ${detectedStand}`,
      severity: "pass",
    });
  } else {
    items.push({
      id: "position",
      label: "Spawn Position",
      detail: "Apron / Stand (gate not matched)",
      severity: "pass",
    });
  }

  // 5. Engines State
  if (sim.engines_running) {
    items.push({
      id: "engines",
      label: "Engines",
      detail: "Engines running — cold & dark / engines OFF recommended at stand",
      severity: "warn",
    });
  } else {
    items.push({
      id: "engines",
      label: "Engines",
      detail: "Engines OFF",
      severity: "pass",
    });
  }

  // 6. Fuel & Sim Rate
  if (sim.fuel_kg <= 100 && !isDemoMode) {
    items.push({
      id: "fuel",
      label: "Fuel",
      detail: `Low fuel detected (${Math.round(sim.fuel_kg)} kg)`,
      severity: "warn",
    });
  }

  if (sim.sim_rate > 1.05 || sim.is_paused) {
    items.push({
      id: "simrate",
      label: "Sim Rate / Pause",
      detail: sim.is_paused ? "Simulator is paused" : `Sim rate is ${sim.sim_rate}x (set to 1x)`,
      severity: "warn",
    });
  }

  const blockerCount = items.filter((i) => i.severity === "block").length;
  const warningCount = items.filter((i) => i.severity === "warn").length;

  return {
    items,
    canStart: blockerCount === 0,
    warningCount,
    blockerCount,
    onRunwayIdent,
  };
}
