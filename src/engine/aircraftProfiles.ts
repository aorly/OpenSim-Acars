import defaultMsfs from "../data/aircraft-profiles/_default_msfs.json";
import fenixA320 from "../data/aircraft-profiles/fenix-a320.json";
import fbwA320n from "../data/aircraft-profiles/flybywire-a320n.json";
import pmdg737 from "../data/aircraft-profiles/pmdg-737-msfs.json";
import iniA350 from "../data/aircraft-profiles/inibuilds-a350.json";
import type { AircraftActionEvent, SimSnapshot } from "../types/acars";

interface AcarsMatchClause {
  scope?: string;
  op?: string;
  keyword?: string;
}

interface AcarsFeatureCondition {
  kind: "simvar" | "lvar" | "dataref" | string;
  address: string;
  valueType?: string;
  operator?: string;
  value?: number | boolean | string;
}

interface AcarsFeatureRule {
  if?: {
    all?: AcarsFeatureCondition[];
    any?: AcarsFeatureCondition[];
  };
  action: {
    value: boolean | number | string;
  };
}

export interface AcarsAircraftProfile {
  meta: {
    id: string;
    name: string;
    sim?: string;
    priority?: number;
  };
  match?: AcarsMatchClause[][];
  mappings?: {
    flapNames?: Array<{ value: number; label: string }>;
  };
  features?: Record<string, AcarsFeatureRule[]>;
}

const BUNDLED_PROFILES: AcarsAircraftProfile[] = [
  fenixA320 as unknown as AcarsAircraftProfile,
  fbwA320n as unknown as AcarsAircraftProfile,
  pmdg737 as unknown as AcarsAircraftProfile,
  iniA350 as unknown as AcarsAircraftProfile,
  defaultMsfs as unknown as AcarsAircraftProfile,
].sort((a, b) => (b.meta.priority ?? 0) - (a.meta.priority ?? 0));

const FEATURE_LABELS: Record<string, string> = {
  APU: "APU",
  Autopilot: "Autopilot",
  Battery: "Battery",
  ExternalPower: "External Power",
  BeaconLights: "Beacon Lights",
  LandingLights: "Landing Lights",
  NavigationLights: "Nav Lights",
  StrobeLights: "Strobe Lights",
  TaxiLights: "Taxi Lights",
};

/**
 * Matches an aircraft title/ICAO against bundled phpvms/acars-config JSON profiles by priority.
 */
export function matchAircraftProfile(titleOrIcao: string): AcarsAircraftProfile {
  const hay = titleOrIcao.toLowerCase();
  for (const profile of BUNDLED_PROFILES) {
    const groups = profile.match ?? [];
    for (const group of groups) {
      if (group.length === 0) {
        return profile;
      }
      const ok = group.every((clause) => {
        const kw = (clause.keyword ?? "").toLowerCase();
        if (!kw) return true;
        if (clause.op === "equals") return hay === kw;
        return hay.includes(kw);
      });
      if (ok) return profile;
    }
  }
  return defaultMsfs as unknown as AcarsAircraftProfile;
}

function readVar(cond: AcarsFeatureCondition, snap: SimSnapshot): number | boolean | undefined {
  if (cond.kind === "lvar") {
    return snap.lvars?.[cond.address];
  }

  const addr = cond.address.toUpperCase();
  if (addr.includes("APU SWITCH")) return Boolean(snap.apu_on);
  if (addr.includes("AUTOPILOT MASTER")) return Boolean(snap.autopilot_on);
  if (addr.includes("AUTOPILOT DISENGAGED")) return !snap.autopilot_on;
  if (addr.includes("ELECTRICAL MASTER BATTERY") || addr.includes("BATTERY CONNECTION")) {
    return Boolean(snap.battery_on);
  }
  if (addr.includes("EXTERNAL POWER")) return Boolean(snap.external_power_on);
  if (addr.includes("LIGHT BEACON")) return Boolean(snap.beacon_lights_on);
  if (addr.includes("LIGHT LANDING")) return Boolean(snap.landing_lights_on);
  if (addr.includes("LIGHT NAV")) return Boolean(snap.nav_lights_on);
  if (addr.includes("LIGHT STROBE")) return Boolean(snap.strobe_lights_on);
  if (addr.includes("LIGHT TAXI")) return Boolean(snap.taxi_lights_on);
  return undefined;
}

function evalCond(cond: AcarsFeatureCondition, snap: SimSnapshot): boolean {
  const actual = readVar(cond, snap);
  if (actual === undefined) return false;
  switch (cond.operator) {
    case "equal":
      return actual === cond.value || Number(actual) === Number(cond.value);
    case "notEqual":
      return actual !== cond.value;
    case "greaterThan":
      return Number(actual) > Number(cond.value);
    case "lessThan":
      return Number(actual) < Number(cond.value);
    default:
      return Boolean(actual);
  }
}

function evalFeature(rules: AcarsFeatureRule[], snap: SimSnapshot): boolean | number | string | null {
  for (const rule of rules) {
    if (!rule.if) {
      return rule.action.value;
    }
    const allOk = !rule.if.all || rule.if.all.every((c) => evalCond(c, snap));
    const anyOk = !rule.if.any || rule.if.any.some((c) => evalCond(c, snap));
    if (allOk && anyOk) {
      return rule.action.value;
    }
  }
  return null;
}

/**
 * Monitors aircraft switch/flap/gear state changes using phpvms/acars-config JSON profiles.
 */
export class AircraftActionMonitor {
  public profile: AcarsAircraftProfile;
  public events: AircraftActionEvent[] = [];
  private prevState = new Map<string, string>();
  private initialized = false;

  constructor(titleOrIcao = "") {
    this.profile = matchAircraftProfile(titleOrIcao);
  }

  public update(snap: SimSnapshot, nowIso = new Date().toISOString()): AircraftActionEvent[] {
    const nextState = new Map<string, string>();

    const features = this.profile.features ?? {};
    for (const [key, label] of Object.entries(FEATURE_LABELS)) {
      const rules = features[key];
      let val: boolean | number | string | null = null;
      if (rules) {
        val = evalFeature(rules, snap);
      }
      // Fall back to direct SimSnapshot booleans if an L-Var isn't populated yet
      if (val === null) {
        val = fallbackBool(key, snap);
      }
      nextState.set(key, val ? "ON" : "OFF");
      void label;
    }

    if (typeof snap.flaps_index === "number") {
      const mapped = this.profile.mappings?.flapNames?.find((f) => f.value === snap.flaps_index);
      nextState.set("Flaps", mapped ? mapped.label : `POS ${snap.flaps_index}`);
    }

    if (typeof snap.gear_down === "boolean") {
      nextState.set("Gear", snap.gear_down ? "DOWN" : "UP");
    }

    nextState.set("Engines", snap.engines_running ? "ON" : "OFF");
    if (typeof snap.seatbelts_on === "boolean") {
      nextState.set("Seatbelts", snap.seatbelts_on ? "ON" : "OFF");
    }
    if (typeof snap.pushback_active === "boolean") {
      nextState.set("Pushback", snap.pushback_active ? "ACTIVE" : "OFF");
    }

    // GSX L-Var interactions (populated when FSUIPC/MobiFlight WASM bridge provides FSDT_GSX_* L-Vars)
    if (snap.lvars) {
      const gsxMap: Array<[string, string]> = [
        ["FSDT_GSX_BOARDING_STATE", "GSX Boarding"],
        ["FSDT_GSX_DEBOARDING_STATE", "GSX Deboarding"],
        ["FSDT_GSX_REFUELING_STATE", "GSX Refueling"],
        ["FSDT_GSX_CATERING_STATE", "GSX Catering"],
        ["FSDT_GSX_DEPARTURE_STATE", "GSX Pushback"],
      ];
      for (const [lvar, label] of gsxMap) {
        const v = snap.lvars[lvar];
        if (typeof v === "number") {
          const stateText =
            v === 4 ? "REQUESTED" : v === 5 ? "IN PROGRESS" : v === 6 ? "COMPLETED" : "IDLE";
          nextState.set(label, stateText);
        }
      }
    }

    const emitted: AircraftActionEvent[] = [];
    if (this.initialized) {
      for (const [key, val] of nextState.entries()) {
        const prev = this.prevState.get(key);
        if (prev !== undefined && prev !== val) {
          const ev: AircraftActionEvent = {
            feature: key,
            label: FEATURE_LABELS[key] ?? key,
            value: val,
            timestamp_utc: nowIso,
          };
          this.events.push(ev);
          emitted.push(ev);
        }
      }
    }

    this.prevState = nextState;
    this.initialized = true;
    return emitted;
  }
}

function fallbackBool(key: string, snap: SimSnapshot): boolean {
  switch (key) {
    case "APU":
      return Boolean(snap.apu_on);
    case "Autopilot":
      return Boolean(snap.autopilot_on);
    case "Battery":
      return Boolean(snap.battery_on);
    case "ExternalPower":
      return Boolean(snap.external_power_on);
    case "BeaconLights":
      return Boolean(snap.beacon_lights_on);
    case "LandingLights":
      return Boolean(snap.landing_lights_on);
    case "NavigationLights":
      return Boolean(snap.nav_lights_on);
    case "StrobeLights":
      return Boolean(snap.strobe_lights_on);
    case "TaxiLights":
      return Boolean(snap.taxi_lights_on);
    default:
      return false;
  }
}
