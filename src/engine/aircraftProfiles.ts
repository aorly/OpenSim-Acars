import defaultMsfs from "../data/aircraft-profiles/_default_msfs.json";
import type { AircraftActionEvent, SimSnapshot } from "../types/acars";

interface AcarsMatchClause {
  scope?: string;
  op?: string;
  keyword?: string;
}

interface AcarsFeatureCondition {
  kind?: "simvar" | "lvar" | "dataref" | "offset" | string;
  address?: string;
  valueType?: string;
  operator?: string;
  value?: number | boolean | string | Array<number | boolean | string>;
  all?: AcarsFeatureCondition[];
  any?: AcarsFeatureCondition[];
  not?: AcarsFeatureCondition;
}

interface AcarsFeatureRule {
  if?: AcarsFeatureCondition;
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
  disabled?: Record<string, boolean>;
  mappings?: {
    flapNames?: Array<{ value: number; label: string }>;
  };
  features?: Record<string, AcarsFeatureRule[]>;
}

// Auto-load ALL bundled phpvms/acars-config JSON profiles (Fenix, FBW, PMDG, iniBuilds, iFly, Aerosoft, ToLiss, Zibo, etc.)
const rawModules = import.meta.glob("../data/aircraft-profiles/*.json", {
  eager: true,
  import: "default",
}) as Record<string, unknown>;

const BUNDLED_PROFILES: AcarsAircraftProfile[] = Object.entries(rawModules)
  .filter(([path]) => !path.endsWith("example.json") && !path.endsWith("_default_flaps.json"))
  .map(([, mod]) => mod as AcarsAircraftProfile)
  .filter((p) => Boolean(p?.meta?.id))
  .sort((a, b) => (b.meta.priority ?? 0) - (a.meta.priority ?? 0));

const FEATURE_LABELS: Record<string, string> = {
  APU: "APU",
  Autopilot: "Autopilot",
  Battery: "Battery",
  ExternalPower: "External Power",
  ParkingBrakes: "Parking Brake",
  Seatbelts: "Seatbelts",
  BeaconLights: "Beacon Lights",
  LandingLights: "Landing Lights",
  NavigationLights: "Nav Lights",
  StrobeLights: "Strobe Lights",
  TaxiLights: "Taxi Lights",
  LogoLights: "Logo Lights",
  WingLights: "Wing Lights",
  WingAntiIce: "Wing Anti-Ice",
  AntiIce: "Anti-Ice",
  Packs: "Packs",
  Doors: "Doors",
  EmergencyLights: "Emergency Lights",
};

/**
 * Matches an aircraft title/ICAO against all bundled phpvms/acars-config JSON profiles by priority.
 */
export function matchAircraftProfile(titleOrIcao: string, simHint = "msfs"): AcarsAircraftProfile {
  const hay = titleOrIcao.toLowerCase();
  const simLower = simHint.toLowerCase();

  if(simLower.includes("msfs")){
    const aliases:[RegExp,string][]=[
      [/\bfnx[ _-]?(?:a?3(?:19|20|21))|fenix.*a?3(?:19|20|21)/,"fenix_a320"],
      [/a32nx|(?:flybywire|\bfbw\b).*a(?:320|20n)/,"flybywire_a320n"],
      [/ini[ -]?builds.*a?350|a350.*ini[ -]?builds/,"inibuilds_a350"],
      [/ini[ -]?builds.*a?3(?:00|10)/,"inibuilds_a300"],
      [/pmdg.*(?:b73[6789]|b38m)/,"pmdg_737_msfs"],
      [/pmdg.*b77[237wf]/,"pmdg_777_msfs"],
      [/synaptic.*(?:bcs[13]|a22)/,"synaptic_a220"]
    ];
    const hit=aliases.find(([pattern])=>pattern.test(hay));
    const selected=hit&&BUNDLED_PROFILES.find(p=>p.meta.id===hit[1]);
    if(selected)return selected;
  }
  for (const profile of BUNDLED_PROFILES) {
    const pSim = (profile.meta.sim ?? "").toLowerCase();
    if (pSim && simLower && !simLower.includes(pSim) && pSim !== "all") {
      continue;
    }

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
  if (!cond.address) return undefined;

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
  if (addr.includes("BRAKE PARKING")) return Boolean(snap.parking_brake);
  if (addr.includes("SEATBELT")) return Boolean(snap.seatbelts_on);
  if (addr.includes("LIGHT BEACON")) return Boolean(snap.beacon_lights_on);
  if (addr.includes("LIGHT LANDING")) return Boolean(snap.landing_lights_on);
  if (addr.includes("LIGHT NAV")) return Boolean(snap.nav_lights_on);
  if (addr.includes("LIGHT STROBE")) return Boolean(snap.strobe_lights_on);
  if (addr.includes("LIGHT TAXI")) return Boolean(snap.taxi_lights_on);
  return undefined;
}

function evalCond(cond: AcarsFeatureCondition, snap: SimSnapshot): boolean {
  if (!cond || typeof cond !== "object") return false;

  // Support arbitrary nested boolean groups (e.g., Fenix Battery / Packs / AntiIce)
  if (Array.isArray(cond.all) || Array.isArray(cond.any) || cond.not !== undefined) {
    const allOk = !Array.isArray(cond.all) || cond.all.every((c) => evalCond(c, snap));
    const anyOk = !Array.isArray(cond.any) || cond.any.some((c) => evalCond(c, snap));
    const notOk = cond.not === undefined || !evalCond(cond.not, snap);
    return allOk && anyOk && notOk;
  }

  const actual = readVar(cond, snap);
  if (actual === undefined) return false;
  switch (cond.operator) {
    case "equal":
      return actual === cond.value || Number(actual) === Number(cond.value);
    case "notEqual":
      return actual !== cond.value && Number(actual) !== Number(cond.value);
    case "noneEqual":
      if (Array.isArray(cond.value)) {
        return cond.value.every((v) => actual !== v && Number(actual) !== Number(v));
      }
      return actual !== cond.value && Number(actual) !== Number(cond.value);
    case "greaterThan":
      return Number(actual) > Number(cond.value);
    case "greaterThanInclusive":
      return Number(actual) >= Number(cond.value);
    case "lessThan":
      return Number(actual) < Number(cond.value);
    case "lessThanInclusive":
      return Number(actual) <= Number(cond.value);
    case "bitsSet": {
      const mask = Number(cond.value);
      return Number.isFinite(mask) && (Math.trunc(Number(actual)) & Math.trunc(mask)) === Math.trunc(mask);
    }
    default:
      return Boolean(actual);
  }
}

function collectLvars(cond: AcarsFeatureCondition | undefined, out: Set<string>): void {
  if (!cond || typeof cond !== "object") return;
  if (cond.kind === "lvar" && cond.address) {
    out.add(cond.address);
  }
  if (Array.isArray(cond.all)) cond.all.forEach((c) => collectLvars(c, out));
  if (Array.isArray(cond.any)) cond.any.forEach((c) => collectLvars(c, out));
  if (cond.not) collectLvars(cond.not, out);
}

function evalFeature(rules: AcarsFeatureRule[], snap: SimSnapshot): boolean | number | string | null {
  // If rules rely on L-Vars and none of those L-Vars are populated (e.g. MobiFlight WASM not installed),
  // return null so we gracefully fall back to standard MSFS SimVars instead of always reporting OFF.
  const referencedLvars = new Set<string>();
  for (const rule of rules) {
    collectLvars(rule.if, referencedLvars);
  }
  if (referencedLvars.size > 0) {
    const lvars = snap.lvars ?? {};
    let hasAll = true;
    for (const name of referencedLvars) {
      if (!(name in lvars) || !Number.isFinite(lvars[name])) hasAll = false;
    }
    if (!hasAll) {
      return null;
    }
  }

  for (const rule of rules) {
    if (!rule.if) {
      return rule.action.value;
    }
    if (evalCond(rule.if, snap)) {
      return rule.action.value;
    }
  }
  return null;
}

/**
 * Monitors aircraft switch/flap/gear/GSX state changes across all 35+ bundled phpvms/acars-config profiles.
 */
export class AircraftActionMonitor {
  public profile: AcarsAircraftProfile;
  public events: AircraftActionEvent[] = [];
  private prevState = new Map<string, string>();
  private pendingChange = new Map<string, { val: string; sinceMs: number }>();
  private initialized = false;

  constructor(titleOrIcao = "", simHint = "msfs") {
    this.profile = matchAircraftProfile(titleOrIcao, simHint);
  }

  public checkpoint() {return {events:this.events,previous:[...this.prevState]};}
  public restore(state: {events: AircraftActionEvent[];previous:Array<[string,string]>}) {
    this.events=state.events.slice(-5000);this.prevState=new Map(state.previous);this.initialized=this.prevState.size>0;
  }

  public update(snap: SimSnapshot, nowIso = new Date().toISOString()): AircraftActionEvent[] {
    if (snap.aircraft_title?.trim() && snap.connected) {
      const simHint = snap.simulator.toLowerCase().includes("xplane") ? "xplane" : "msfs";
      const matched = matchAircraftProfile(snap.aircraft_title, simHint);
      if (matched.meta.id !== this.profile.meta.id) {
        this.profile = matched;
        this.prevState.clear();
        this.pendingChange.clear();
        this.initialized=false;
      }
    }

    const nextState = new Map<string, string>();

    const features = this.profile.features ?? {};
    for (const [key] of Object.entries(FEATURE_LABELS)) {
      if(this.profile.disabled?.[key])continue;
      const rules = features[key];
      let val: boolean | number | string | null = null;
      if (key==="Seatbelts" && this.profile.meta.id==="synaptic_a220" && snap.aircraft_profile_id==="synaptic_a220") {
        val = fallbackBool(key,snap);
      } else if (rules) {
        val = evalFeature(rules, snap);
      }
      if (val === "ignore") {
        continue;
      }
      if (val === null) {
        val = fallbackBool(key, snap);
      }
      if (val !== null) {
        nextState.set(key, val ? "ON" : "OFF");
      }
    }

    if (typeof snap.flaps_index === "number") {
      const mapped = this.profile.mappings?.flapNames?.find((f) => f.value === snap.flaps_index);
      nextState.set("Flaps", mapped ? mapped.label : `POS ${snap.flaps_index}`);
    }

    if (typeof snap.gear_down === "boolean") {
      nextState.set("Gear", snap.gear_down ? "DOWN" : "UP");
    }
    if (typeof snap.spoilers_armed === "boolean") {
      nextState.set("Spoilers Armed", snap.spoilers_armed ? "ARMED" : "DISARMED");
    }
    if (typeof snap.reversers_engaged === "boolean") {
      nextState.set("Reversers", snap.reversers_engaged ? "DEPLOYED" : "STOWED");
    }
    if (typeof snap.baro_std === "boolean") {
      nextState.set("Baro Mode", snap.baro_std ? "STD" : "QNH");
    }

    nextState.set("Engines", snap.engines_running ? "ON" : "OFF");
    if (typeof snap.pushback_active === "boolean") {
      nextState.set("Pushback", snap.pushback_active ? "ACTIVE" : "OFF");
    }
    if (typeof snap.com1_mhz === "number" && snap.com1_mhz > 100) {
      nextState.set("COM1", `${snap.com1_mhz.toFixed(3)} MHz`);
    }
    if (snap.squawk && /^\d{4}$/.test(snap.squawk)) {
      nextState.set("Squawk", snap.squawk);
    }
    if (typeof snap.transponder_mode === "number") {
      const xpdrName = ["OFF", "STBY", "TEST", "ON", "ALT", "GND"][snap.transponder_mode] ?? "STBY";
      nextState.set("Transponder", xpdrName);
    }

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
        if (typeof v === "number" && Number.isFinite(v)) {
          const stateText =
            v === 4 ? "REQUESTED" : v === 5 ? "IN PROGRESS" : v === 6 ? "COMPLETED" : "IDLE";
          nextState.set(label, stateText);
        }
      }
      if (typeof snap.lvars["FSDT_GSX_JETWAY"] === "number") {
        nextState.set("GSX Jetway", snap.lvars["FSDT_GSX_JETWAY"] >= 5 ? "CONNECTED" : "DISCONNECTED");
      }
      if (typeof snap.lvars["FSDT_GSX_CHOCKS"] === "number") {
        nextState.set("GSX Chocks", snap.lvars["FSDT_GSX_CHOCKS"] >= 1 ? "SET" : "REMOVED");
      }
      if (typeof snap.lvars["FSDT_GSX_GPU_STATE"] === "number") {
        nextState.set("GSX GPU", snap.lvars["FSDT_GSX_GPU_STATE"] >= 5 ? "CONNECTED" : "OFF");
      }
    }

    const emitted: AircraftActionEvent[] = [];
    const nowMs = Date.parse(nowIso) || Date.now();
    const DEBOUNCE_KEYS = new Set(["BeaconLights", "StrobeLights", "NavLights", "NavigationLights", "Pushback", "COM1", "Squawk"]);
    const CONTEXT_KEYS = new Set(["Flaps", "Gear", "Autopilot", "LandingLights", "Spoilers Armed", "Reversers", "Baro Mode", "Seatbelts"]);

    if (this.initialized) {
      for (const [key, val] of nextState.entries()) {
        const prev = this.prevState.get(key);
        if (prev === undefined) {
          this.prevState.set(key, val);
          continue;
        }
        if (prev === val) {
          this.pendingChange.delete(key);
          continue;
        }
        if (DEBOUNCE_KEYS.has(key)) {
          const pend = this.pendingChange.get(key);
          if (!pend || pend.val !== val) {
            this.pendingChange.set(key, { val, sinceMs: nowMs });
            continue;
          }
          if (nowMs - pend.sinceMs < 2500) {
            continue;
          }
          this.pendingChange.delete(key);
        }

        let displayVal = val;
        if (CONTEXT_KEYS.has(key)) {
          const alt = `${Math.round(snap.altitude_msl_ft).toLocaleString()} ft`;
          const spd = snap.on_ground ? `${Math.round(snap.gs_kt)} kt GS` : `${Math.round(snap.ias_kt)} kt IAS`;
          displayVal = `${val} (${alt} · ${spd})`;
        }

        const ev: AircraftActionEvent = {
          feature: key,
          label: FEATURE_LABELS[key] ?? key,
          value: displayVal,
          timestamp_utc: nowIso,
        };
        this.events.push(ev);
        emitted.push(ev);
        this.prevState.set(key, val);
      }
    } else {
      this.prevState = nextState;
      this.initialized = true;
    }

    return emitted;
  }
}

function fallbackBool(key: string, snap: SimSnapshot): boolean | null {
  switch (key) {
    case "APU":
      return snap.metric_availability?.apu_on === false || typeof snap.apu_on !== "boolean" ? null : snap.apu_on;
    case "Autopilot":
      return snap.metric_availability?.autopilot_on === false || typeof snap.autopilot_on !== "boolean" ? null : snap.autopilot_on;
    case "Battery":
      return snap.metric_availability?.battery_on === false || typeof snap.battery_on !== "boolean" ? null : snap.battery_on;
    case "ExternalPower":
      return snap.metric_availability?.external_power_on === false || typeof snap.external_power_on !== "boolean" ? null : snap.external_power_on;
    case "ParkingBrakes":
      return snap.metric_availability?.parking_brake === false || typeof snap.parking_brake !== "boolean" ? null : snap.parking_brake;
    case "Seatbelts":
      return snap.metric_availability?.seatbelts_on === false || typeof snap.seatbelts_on !== "boolean" ? null : snap.seatbelts_on;
    case "BeaconLights":
      return snap.metric_availability?.beacon_lights_on === false || typeof snap.beacon_lights_on !== "boolean" ? null : snap.beacon_lights_on;
    case "LandingLights":
      return snap.metric_availability?.landing_lights_on === false || typeof snap.landing_lights_on !== "boolean" ? null : snap.landing_lights_on;
    case "NavigationLights":
      return snap.metric_availability?.nav_lights_on === false || typeof snap.nav_lights_on !== "boolean" ? null : snap.nav_lights_on;
    case "StrobeLights":
      return snap.metric_availability?.strobe_lights_on === false || typeof snap.strobe_lights_on !== "boolean" ? null : snap.strobe_lights_on;
    case "TaxiLights":
      return snap.metric_availability?.taxi_lights_on === false || typeof snap.taxi_lights_on !== "boolean" ? null : snap.taxi_lights_on;
    default:
      return null;
  }
}

const FEATURE_METRICS:Record<string,string>={APU:"apu_on",Autopilot:"autopilot_on",Battery:"battery_on",ExternalPower:"external_power_on",ParkingBrakes:"parking_brake",Seatbelts:"seatbelts_on",BeaconLights:"beacon_lights_on",LandingLights:"landing_lights_on",NavigationLights:"nav_lights_on",StrobeLights:"strobe_lights_on",TaxiLights:"taxi_lights_on",Packs:"packs_on",AntiIce:"anti_ice_on",WingAntiIce:"wing_anti_ice_on"};

/** Rules, action log and traces consume this same normalized aircraft state. */
export function normalizeAircraftSnapshot(snap: SimSnapshot, profile=matchAircraftProfile(snap.aircraft_title??"",snap.simulator.includes("xplane")?"xplane":"msfs")): SimSnapshot {
  const next={...snap,aircraft_profile_id:profile.meta.id,metric_availability:{...snap.metric_availability},metric_sources:{...snap.metric_sources}};
  const out=next as unknown as Record<string,unknown>;

  for(const [key,val] of Object.entries(snap)) if(typeof val==="number"||typeof val==="boolean") {
    next.metric_availability[key]=snap.metric_availability?.[key]!==false && (typeof val==="boolean"||Number.isFinite(val));next.metric_sources[key]=next.metric_availability[key]?"simulator":"unavailable";
  }
  for(const [feature,key] of Object.entries(FEATURE_METRICS)) {
    const rules=profile.features?.[feature];if(!rules)continue;
    const needed=new Set<string>();rules.forEach(r=>collectLvars(r.if,needed));
    const actual=evalFeature(rules,snap);
    if (profile.meta.id === "synaptic_a220" && feature === "Seatbelts") {
      const selector = snap.lvars?.["A22X Seat Belt Lights"];
      if (selector === 0 || selector === 2) {
        out[key] = selector === 2;
        next.metric_availability[key] = true;
        next.metric_sources[key] = "aircraft_lvar";
      } else {
        const available = snap.connected && typeof snap.seatbelts_on === "boolean" && snap.metric_availability?.seatbelts_on !== false;
        out[key] = available ? snap.seatbelts_on : undefined;
        next.metric_availability[key] = available;
        next.metric_sources[key] = available ? "simulator" : "unavailable";
      }
      continue;
    }
    if(profile.disabled?.[feature]||actual==="ignore"||(needed.size>0&&actual===null)) {
      next.metric_availability[key]=false;next.metric_sources[key]="unavailable";out[key]=undefined;
    } else if(typeof actual==="boolean") {out[key]=actual;next.metric_availability[key]=true;next.metric_sources[key]=needed.size?"aircraft_lvar":"simulator";}
  }
  // The only current STD-mode reader is the Fenix L-Var; OFF is not a fallback for other aircraft.
  if(!profile.meta.id.startsWith("fenix")||!Number.isFinite(snap.lvars?.S_FC_CAPT_EFIS_BARO_STD)) {
    out.baro_std=undefined;next.metric_availability.baro_std=false;next.metric_sources.baro_std="unavailable";
  } else {out.baro_std=snap.lvars!.S_FC_CAPT_EFIS_BARO_STD>=1;next.metric_availability.baro_std=true;next.metric_sources.baro_std="aircraft_lvar";}
  if(snap.simulator.toLowerCase().includes("xplane")) {
    const received=new Set(["lat","lon","altitude_msl_ft","altitude_agl_ft","ias_kt","gs_kt","vs_fpm","heading_true","pitch_deg","bank_deg","g_force","fuel_kg","on_ground"]);
    for(const key of Object.keys(next.metric_availability))if(!received.has(key)){next.metric_availability[key]=false;next.metric_sources[key]="unavailable";}
  }
  const selected=new Set<string>();Object.values(profile.features??{}).forEach(rules=>rules.forEach(r=>collectLvars(r.if,selected)));
  if(profile.meta.id.startsWith("fenix")){selected.add("S_FC_CAPT_EFIS_BARO_STD");selected.add("S_PED_SPOILER_ARM");}
  extraSignals(profile.meta.id).forEach(n=>selected.add(n));
  next.lvars=Object.fromEntries(Object.entries(snap.lvars??{}).filter(([key,val])=>(selected.has(key)||(profile.meta.id==="synaptic_a220" && key.startsWith("A22X "))||key.startsWith("FSDT_GSX_"))&&Number.isFinite(val)));
  return next;
}


function extraSignals(id:string):string[]{
 if(id==="flybywire_a320n")return ["A32NX_AIRLINER_VR_SPEED","A32NX_OVHD_APU_MASTER_SW_PB_IS_ON"];
 if(id==="synaptic_a220")return ["A22X Seat Belt Lights","A22X No PED Lights","A22X Passenger Oxygen","A22X Cockpit Door Open","A22X APU Door","A22X NLG Door"];
 if(id==="fenix_a320")return ["S_FC_CAPT_EFIS_BARO_STD","S_PED_SPOILER_ARM","S_MIP_PARKING_BRAKE"];
 return [];
}
export interface AircraftCompatibilityReading {
  id: string; label: string; available: boolean; disabled: boolean;
  value: number | boolean | null; unit: string; source: string; reason: string;
}

/** A transport heartbeat never proves that an aircraft-specific switch is available. */
export function describeAircraftCompatibility(snap: SimSnapshot, demo=false) {
  const profile=BUNDLED_PROFILES.find(p=>p.meta.id===snap.aircraft_profile_id)
    ??matchAircraftProfile(snap.aircraft_title??"",snap.simulator.includes("xplane")?"xplane":"msfs");
  const isDemo=demo||snap.simulator.toLowerCase().includes("demo");
  const live=snap.connected&&!isDemo;
  const inactiveReason=isDemo?"Demo readings are not live":"Simulator not connected";
  const expected=new Set<string>();
  const rows:AircraftCompatibilityReading[]=[];
  if(profile.meta.id.startsWith("fenix")) {expected.add("S_FC_CAPT_EFIS_BARO_STD");expected.add("S_PED_SPOILER_ARM");}
  for(const [id,label,unit] of [["wingspan_m","Wingspan","m"],["altitude_msl_ft","Altitude","ft"],["ias_kt","Airspeed","kt"],["fuel_kg","Fuel","kg"],["gs_kt","Groundspeed","kt"],
    ["flaps_index","Flap position","index"],["gear_down","Gear down",""],["spoilers_armed","Spoilers armed",""],["baro_std","STD barometer mode",""]]) {
    const value=(snap as unknown as Record<string,unknown>)[id];
    const available=live&&(typeof value==="boolean"||typeof value==="number"&&Number.isFinite(value))&&snap.metric_availability?.[id]!==false;
    rows.push({id,label,unit,available,disabled:false,value:available?value as number|boolean:null,source:snap.metric_sources?.[id]==="aircraft_lvar"?"Aircraft variable":"Simulator",reason:live?"Not received":inactiveReason});
  }
  function unsupported(c:AcarsFeatureCondition|undefined):boolean {
    if(!c)return false;
    if(c.all?.some(unsupported)||c.any?.some(unsupported)||c.not&&unsupported(c.not))return true;
    return Boolean(c.address&&c.kind!=="lvar"&&readVar(c,snap)===undefined);
  }
  for(const [feature,rules] of Object.entries(profile.features??{})) {
    const needed=new Set<string>();rules.forEach(r=>collectLvars(r.if,needed));
    const disabled=profile.disabled?.[feature]===true||evalFeature(rules,snap)==="ignore";
    if(!disabled)needed.forEach(n=>expected.add(n));
    const value=evalFeature(rules,snap),metric=FEATURE_METRICS[feature];
    const missing=[...needed].some(n=>!Number.isFinite(snap.lvars?.[n]));
    const unsupportedInput=rules.some(r=>unsupported(r.if));
    const available=live&&!disabled&&!missing&&!unsupportedInput&&(typeof value==="boolean"||typeof value==="number"&&Number.isFinite(value))&&(!metric||snap.metric_availability?.[metric]!==false);
    rows.push({id:"feature:"+feature,label:FEATURE_LABELS[feature]??feature,unit:"",available,disabled,
      value:available?value as number|boolean:null,source:needed.size?"Aircraft variable":"Simulator",
      reason:disabled?"Disabled by aircraft profile":!live?inactiveReason:unsupportedInput?"Input not supported by this connection":missing?"Aircraft variable not received":"Reading unavailable"});
  }
  extraSignals(profile.meta.id).forEach(n=>expected.add(n));
  const signals=[...expected].sort().map(name=>({name,value:live&&Number.isFinite(snap.lvars?.[name])?snap.lvars![name]:null}));
  const received=[...expected].filter(n=>Number.isFinite(snap.lvars?.[n]));
  const gsx=Object.keys(snap.lvars??{}).filter(n=>n.startsWith("FSDT_GSX_")&&Number.isFinite(snap.lvars?.[n]));
  return {profile,live,demo:isDemo,rows,signals,
    available:rows.filter(r=>r.available).length,expectedLvars:expected.size,receivedLvars:live?received.length:0,gsxLvars:live?gsx.length:0,
    generic:(profile.meta.priority??0)<=1,diagnostics:snap.lvar_diagnostics??null};
}
