import { useMemo, useState } from "react";
import {
  Calendar,
  Check,
  CheckSquare,
  CloudSun,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  Fuel,
  LayoutGrid,
  ListChecks,
  Map as MapIcon,
  Minimize2,
  Navigation,
  Plane,
  Radio,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { FlightMap } from "./FlightMap";
import { VerticalProfile } from "./VerticalProfile";
import { haversineNm } from "../engine/flightEngine";
import type { AiracAirport } from "../engine/airacCache";
import type { PreflightReport } from "../engine/preflightChecks";
import type { HoppieMessage } from "../services/hoppieService";
import { decodeMetar, type MetarEntry } from "../services/metarService";
import type {
  ActiveDispatch,
  AircraftActionEvent,
  DepartureMetrics,
  FlightPhase,
  LandingMetrics,
  OooiTimes,
  PersistedFlightSession,
  RuleEvent,
  SimSnapshot,
} from "../types/acars";

type EfbStage = "summary" | "briefing" | "map" | "checklist" | "log";
type BriefFilter = "summary" | "metar" | "taf" | "ofp" | "hoppie";
type MapPanel = null | "ofp" | "waypoints" | "airfields" | "radios";

interface ChecklistItem {
  id: string;
  label: string;
  expected: string;
  check: (sim: SimSnapshot, dep: DepartureMetrics | null) => boolean;
}

interface ChecklistPhaseGroup {
  id: string;
  label: string;
  phases: FlightPhase[];
  items: ChecklistItem[];
}

function lv(sim: SimSnapshot, key: string): number {
  const v = sim.lvars?.[key];
  return typeof v === "number" ? v : -999;
}

const CHECKLISTS: ChecklistPhaseGroup[] = [
  {
    id: "preflight",
    label: "Preflight",
    phases: ["boarding"],
    items: [
      { id: "bat", label: "Batteries", expected: "ON", check: (s) => Boolean(s.battery_on) || lv(s, "S_OH_ELEC_BAT1") >= 1 || lv(s, "Battery1Switch") >= 1 },
      { id: "ext", label: "External Power / APU", expected: "ON", check: (s) => Boolean(s.external_power_on || s.apu_on) || lv(s, "I_OH_ELEC_EXT_PWR_L") >= 1 || lv(s, "INI_GPU_AVAIL") >= 1 },
      { id: "pbrake", label: "Parking Brake", expected: "SET", check: (s) => s.parking_brake || lv(s, "S_MIP_PARKING_BRAKE") >= 1 },
      { id: "nav", label: "Nav & Logo Lights", expected: "ON", check: (s) => Boolean(s.nav_lights_on) || lv(s, "S_OH_EXT_LT_NAV_LOGO") >= 1 || lv(s, "INI_LIGHTS_NAV") >= 1 },
      { id: "belts", label: "Seatbelt Signs", expected: "ON", check: (s) => Boolean(s.seatbelts_on) || lv(s, "S_OH_SIGNS") >= 1 || lv(s, "S_OH_SIGNS_SEATBELT") >= 1 },
      { id: "qnh", label: "Altimeter QNH Set", expected: "CHECKED", check: (_s, dep) => dep?.qnh_match === true },
    ],
  },
  {
    id: "before_start",
    label: "Before Start",
    phases: ["boarding", "pushback"],
    items: [
      { id: "apu", label: "APU Running", expected: "ON", check: (s) => Boolean(s.apu_on) || lv(s, "S_OH_ELEC_APU_MASTER") >= 1 || lv(s, "INI_APU_MASTER_SWITCH") >= 1 },
      { id: "beacon", label: "Beacon Light", expected: "ON", check: (s) => Boolean(s.beacon_lights_on) || lv(s, "S_OH_EXT_LT_BEACON") >= 1 || lv(s, "INI_LIGHTS_BEACON") >= 1 },
      { id: "doors", label: "Doors Closed", expected: "CLOSED", check: (s) => (lv(s, "Any_Exit_open_L") === 0 && lv(s, "Any_Exit_open_R") === 0) || lv(s, "FSDT_GSX_BOARDING_STATE") === 6 },
      { id: "push", label: "Pushback / Brake Release", expected: "RELEASED", check: (s) => Boolean(s.pushback_active) || !s.parking_brake },
    ],
  },
  {
    id: "before_taxi",
    label: "Before Taxi",
    phases: ["pushback", "taxi_out"],
    items: [
      { id: "eng", label: "Engines Stabilized", expected: "RUNNING", check: (s) => s.engines_running },
      { id: "flaps", label: "Takeoff Flaps", expected: "SET", check: (s) => (s.flaps_index ?? 0) >= 1 },
      { id: "spoilers", label: "Ground Spoilers", expected: "ARMED", check: (s) => Boolean(s.spoilers_armed) || lv(s, "S_PED_SPOILER_ARM") >= 1 },
      { id: "taxi_lt", label: "Taxi / Nose Light", expected: "ON", check: (s) => Boolean(s.taxi_lights_on) || lv(s, "S_OH_EXT_LT_NOSE") >= 1 || lv(s, "INI_LIGHTS_NOSE") >= 1 },
      { id: "autobrk", label: "Autobrake MAX / RTO", expected: "SET", check: (s) => (s.autobrake_level ?? 0) >= 1 },
    ],
  },
  {
    id: "before_takeoff",
    label: "Before Takeoff",
    phases: ["taxi_out", "takeoff"],
    items: [
      { id: "ldg_lt", label: "Landing Lights", expected: "ON", check: (s) => s.landing_lights_on || (lv(s, "S_OH_EXT_LT_LANDING_L") >= 2 && lv(s, "S_OH_EXT_LT_LANDING_R") >= 2) },
      { id: "strobe", label: "Strobe Lights", expected: "ON / AUTO", check: (s) => Boolean(s.strobe_lights_on) || lv(s, "S_OH_EXT_LT_STROBE") >= 1 || lv(s, "INI_LIGHTS_STROBE") >= 1 },
      { id: "xpdr", label: "Transponder TA/RA", expected: "ON / ALT", check: (s) => (s.transponder_mode ?? 0) >= 3 },
      { id: "packs", label: "Packs / Bleeds", expected: "CHECKED", check: (s) => lv(s, "S_OH_PNEUMATIC_PACK_1") >= 1 || lv(s, "INI_AIR_PACK1_BUTTON") >= 1 },
    ],
  },
  {
    id: "climb_cruise",
    label: "Climb / Cruise",
    phases: ["climb", "cruise"],
    items: [
      { id: "gear_up", label: "Landing Gear", expected: "UP", check: (s) => s.gear_down === false },
      { id: "flaps_up", label: "Flaps Retracted", expected: "UP", check: (s) => (s.flaps_index ?? 0) === 0 && !s.on_ground },
      { id: "ap_on", label: "Autopilot", expected: "ENGAGED", check: (s) => Boolean(s.autopilot_on) },
      { id: "ldg_off", label: "Landing Lights (>10,000 ft)", expected: "OFF", check: (s) => s.altitude_msl_ft > 10000 && !s.landing_lights_on },
      { id: "baro_std", label: "Altimeter STD", expected: "STD", check: (s) => Boolean(s.baro_std) || lv(s, "S_FC_CAPT_EFIS_BARO_STD") >= 1 },
    ],
  },
  {
    id: "approach",
    label: "Approach",
    phases: ["descent", "approach", "go_around"],
    items: [
      { id: "app_qnh", label: "Altimeter QNH", expected: "LOCAL QNH", check: (s) => s.altitude_msl_ft < 10000 && !s.baro_std && lv(s, "S_FC_CAPT_EFIS_BARO_STD") !== 1 },
      { id: "app_belts", label: "Seatbelt Signs", expected: "ON", check: (s) => Boolean(s.seatbelts_on) || lv(s, "S_OH_SIGNS") >= 1 },
      { id: "app_ldg", label: "Landing Lights", expected: "ON", check: (s) => s.landing_lights_on || lv(s, "S_OH_EXT_LT_LANDING_L") >= 2 },
      { id: "app_spoil", label: "Spoilers Armed", expected: "ARMED", check: (s) => Boolean(s.spoilers_armed) || lv(s, "S_PED_SPOILER_ARM") >= 1 },
      { id: "app_gear", label: "Landing Gear", expected: "DOWN", check: (s) => s.gear_down === true },
      { id: "app_flaps", label: "Landing Flaps", expected: "CONF 3 / FULL", check: (s) => (s.flaps_index ?? 0) >= 3 },
    ],
  },
  {
    id: "after_landing",
    label: "After Landing",
    phases: ["landing", "taxi_in"],
    items: [
      { id: "al_flaps", label: "Flaps Retracted", expected: "UP", check: (s) => s.on_ground && (s.flaps_index ?? 0) === 0 },
      { id: "al_spoil", label: "Spoilers Disarmed", expected: "DISARMED", check: (s) => s.on_ground && !s.spoilers_armed && (s.spoilers_pct ?? 0) < 5 },
      { id: "al_ldg", label: "Landing Lights", expected: "OFF", check: (s) => s.on_ground && !s.landing_lights_on },
      { id: "al_strobe", label: "Strobe Lights", expected: "OFF", check: (s) => s.on_ground && !s.strobe_lights_on },
      { id: "al_apu", label: "APU Started", expected: "ON", check: (s) => s.on_ground && (Boolean(s.apu_on) || lv(s, "S_OH_ELEC_APU_MASTER") >= 1) },
    ],
  },
  {
    id: "shutdown",
    label: "Shutdown",
    phases: ["shutdown"],
    items: [
      { id: "sd_brake", label: "Parking Brake / Chocks", expected: "SET", check: (s) => s.parking_brake || lv(s, "S_MIP_PARKING_BRAKE") >= 1 || lv(s, "FSDT_GSX_CHOCKS") >= 1 },
      { id: "sd_eng", label: "Engines Shutdown", expected: "OFF", check: (s) => !s.engines_running },
      { id: "sd_beacon", label: "Beacon Light", expected: "OFF", check: (s) => !s.beacon_lights_on && lv(s, "S_OH_EXT_LT_BEACON") !== 1 },
      { id: "sd_belts", label: "Seatbelt Signs", expected: "OFF", check: (s) => !s.seatbelts_on && lv(s, "S_OH_SIGNS") !== 1 },
      { id: "sd_xpdr", label: "Transponder", expected: "STBY / OFF", check: (s) => (s.transponder_mode ?? 0) <= 1 },
    ],
  },
];

function fmtUtc(iso: string | null): string {
  if (!iso) return "--:--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

interface TabletEfbViewProps {
  theme: "dark" | "light";
  view: "idle" | "active" | "finished";
  phase: FlightPhase;
  phaseLabel: string;
  sim: SimSnapshot;
  dispatch: ActiveDispatch | null;
  siteDispatchUrl: string;
  preflight: PreflightReport | null;
  interrupted: PersistedFlightSession | null;
  oooi: OooiTimes;
  liveScore: number;
  detectedStand: string | null;
  activeProfileName: string;
  ruleEvents: RuleEvent[];
  actionEvents: AircraftActionEvent[];
  metars: MetarEntry[];
  hoppieMessages: HoppieMessage[];
  departureMetrics: DepartureMetrics | null;
  landingMetrics: LandingMetrics | null;
  trackCoords: Array<[number, number]>;
  airacCycle: string;
  airacAirports: AiracAirport[];
  pmtilesUrl: string | null;
  cartoKey?: string | null;
  apiBaseUrl: string;
  apiKey: string;
  busy: boolean;
  onRefreshDispatch: () => void;
  onOpenSiteDispatch: () => void;
  onResumeInterrupted: () => void;
  onDiscardInterrupted: () => void;
  onStartFlight: () => void;
  onFinishFlight: () => void;
  onCancelFlight: () => void;
  onRefreshMetars: () => void;
  hoppieLogon: string;
  onPollHoppie: () => Promise<void>;
  onRequestDatis: (icao: string) => Promise<void>;
  onSendLoadsheetTelex: () => Promise<void>;
  onSendCpdlcReply: (
    atcStation: string,
    reply: "WILCO" | "ROGER" | "STANDBY" | "UNABLE",
    incomingPacket?: string,
  ) => Promise<void>;
  onSendTelex: (toCallsign: string, text: string) => Promise<void>;
  onExitToCompact: () => void;
  onSwitchToMini: () => void;
}

export function TabletEfbView({
  theme,
  view,
  phase,
  phaseLabel,
  sim,
  dispatch,
  siteDispatchUrl: _siteDispatchUrl,
  preflight,
  interrupted,
  oooi,
  liveScore,
  detectedStand,
  activeProfileName,
  ruleEvents,
  actionEvents,
  metars,
  hoppieMessages,
  departureMetrics,
  landingMetrics,
  trackCoords,
  airacCycle,
  airacAirports,
  pmtilesUrl,
  cartoKey = null,
  apiBaseUrl,
  apiKey,
  busy,
  onRefreshDispatch,
  onOpenSiteDispatch,
  onResumeInterrupted,
  onDiscardInterrupted,
  onStartFlight,
  onFinishFlight,
  onCancelFlight,
  onRefreshMetars,
  hoppieLogon,
  onPollHoppie,
  onRequestDatis,
  onSendLoadsheetTelex,
  onSendCpdlcReply,
  onSendTelex,
  onExitToCompact,
  onSwitchToMini,
}: TabletEfbViewProps) {
  const [stage, setStage] = useState<EfbStage>("summary");
  const [briefFilter, setBriefFilter] = useState<BriefFilter>("summary");
  const [wxMode, setWxMode] = useState<"raw" | "decode">("raw");
  const [selectedAirport, setSelectedAirport] = useState<string | null>(null);
  const [mapPanel, setMapPanel] = useState<MapPanel>(null);
  const [selectedChecklist, setSelectedChecklist] = useState<string | null>(null);
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const [telexTo, setTelexTo] = useState("JGOOPS");
  const [telexBody, setTelexBody] = useState("");
  const [hoppieNotice, setHoppieNotice] = useState<string | null>(null);
  const [ofpSearch, setOfpSearch] = useState("");
  const [ofpCopied, setOfpCopied] = useState(false);
  const [showPreflightDetails, setShowPreflightDetails] = useState(false);

  const activeChecklist = useMemo(() => {
    if (selectedChecklist) {
      return CHECKLISTS.find((c) => c.id === selectedChecklist) ?? CHECKLISTS[0];
    }
    return CHECKLISTS.find((c) => c.phases.includes(phase)) ?? CHECKLISTS[0];
  }, [selectedChecklist, phase]);

  const progress = useMemo(() => {
    if (
      !dispatch ||
      dispatch.departure.lat === null ||
      dispatch.departure.lon === null ||
      dispatch.arrival.lat === null ||
      dispatch.arrival.lon === null
    ) {
      return null;
    }
    const totalNm = Math.max(
      1,
      haversineNm(dispatch.departure.lat, dispatch.departure.lon, dispatch.arrival.lat, dispatch.arrival.lon),
    );
    const remNm = haversineNm(sim.lat, sim.lon, dispatch.arrival.lat, dispatch.arrival.lon);
    const pct = Math.max(0, Math.min(100, Math.round(((totalNm - remNm) / totalNm) * 100)));
    const gs = sim.gs_kt > 40 ? sim.gs_kt : 0;
    const etaUtc = gs > 0 ? fmtUtc(new Date(Date.now() + (remNm / gs) * 3600000).toISOString()) : "--:--";
    return { pct, remNm: Math.round(remNm), totalNm: Math.round(totalNm), etaUtc };
  }, [dispatch, sim.lat, sim.lon, sim.gs_kt]);

  const briefAirports = useMemo(() => {
    const list: Array<{ icao: string; name: string; role: string }> = [];
    if (dispatch?.departure.icao) {
      list.push({ icao: dispatch.departure.icao, name: dispatch.departure.name, role: "Departure" });
    }
    if (dispatch?.arrival.icao) {
      list.push({ icao: dispatch.arrival.icao, name: dispatch.arrival.name, role: "Destination" });
    }
    if (dispatch?.alternate_icao) {
      list.push({ icao: dispatch.alternate_icao, name: "Alternate", role: "Alternate" });
    }
    return list;
  }, [dispatch]);

  const activeBriefIcao = selectedAirport ?? briefAirports[0]?.icao ?? null;
  const activeMetar = metars.find((m) => m.icao === activeBriefIcao) ?? null;
  const decodedActive = activeMetar ? decodeMetar(activeMetar.raw) : null;
  const ls = dispatch?.simbrief.loadsheet ?? null;
  const u = ls?.units ?? "kg";
  const fmtW = (v: number | null | undefined) => (v != null ? `${v.toLocaleString()} ${u}` : "—");
  const xpdrLabel = ["OFF", "STBY", "TEST", "ON", "ALT", "GND"][sim.transponder_mode ?? 1] ?? "STBY";
  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="efb-root">
      {/* Skybook-inspired EFB Bar with centered Callsign Pill */}
      <div className="efb-bar tabular">
        <div className="efb-bar-left">
          <span className={`badge ${view === "active" ? "ok" : ""}`}>
            {view === "active" ? phaseLabel : "Ready"}
          </span>
          <span className="muted">{activeProfileName}</span>
        </div>

        <div className="efb-callsign-pill">
          {dispatch
            ? `${dispatch.callsign} · ${dispatch.departure.icao} → ${dispatch.arrival.icao}`
            : "NO ACTIVE FLIGHT"}
        </div>

        <div className="efb-bar-right">
          <span className="badge">Score {liveScore} pts</span>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ height: 30, minHeight: 30, padding: "0 10px", fontSize: 11, whiteSpace: "nowrap" }}
            onClick={onSwitchToMini}
          >
            <Minimize2 size={13} /> Mini
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ height: 30, minHeight: 30, padding: "0 10px", fontSize: 11, whiteSpace: "nowrap" }}
            onClick={onExitToCompact}
          >
            Compact
          </button>
        </div>
      </div>

      {/* MAIN STAGE */}
      <div className="efb-stage">
        {/* 1. SUMMARY STAGE (Skybook Bento Dashboard) */}
        {stage === "summary" && (
          <div className="efb-summary">
            {interrupted && view === "idle" && (
              <div className="efb-card" style={{ borderColor: "var(--sunflower-gold)" }}>
                <div className="status-row">
                  <span className="badge warn">
                    <RotateCcw size={13} /> Interrupted Flight · {interrupted.dispatch.callsign}
                  </span>
                  <span className="muted">
                    {interrupted.dispatch.departure.icao} → {interrupted.dispatch.arrival.icao} (last phase: {interrupted.phase})
                  </span>
                  <div className="row" style={{ flex: "0 0 auto" }}>
                    <button type="button" className="btn btn-primary" style={{ height: 32, minHeight: 32 }} onClick={onResumeInterrupted}>
                      Resume Flight
                    </button>
                    <button type="button" className="btn btn-secondary" style={{ height: 32, minHeight: 32 }} onClick={onDiscardInterrupted}>
                      Discard
                    </button>
                  </div>
                </div>
              </div>
            )}

            {!dispatch ? (
              <div className="efb-card" style={{ margin: "auto", maxWidth: 460, width: "100%", textAlign: "center", padding: 28 }}>
                <Plane size={28} style={{ margin: "0 auto", color: "var(--pilot-primary)" }} />
                <h2 style={{ margin: "4px 0" }}>No active flight booked</h2>
                <p className="muted" style={{ margin: 0 }}>
                  Book any route, tour leg, or charter on JGO Dispatch and generate your SimBrief OFP — OpenSim ACARS checks automatically every 30s.
                </p>
                <div className="row" style={{ marginTop: 8 }}>
                  <button type="button" className="btn btn-primary" onClick={onOpenSiteDispatch}>
                    Open JGO Dispatch <ExternalLink size={14} />
                  </button>
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={onRefreshDispatch}>
                    <RefreshCw size={14} /> Refresh
                  </button>
                </div>
              </div>
            ) : (
              <>
            <div className="status-row" style={{ flexWrap: "wrap" }}>
              <div className="efb-quick-pills">
                <button
                  type="button"
                  className="efb-pill-btn"
                  onClick={() => {
                    setStage("briefing");
                    if (metars.length === 0) onRefreshMetars();
                  }}
                >
                  <CloudSun size={14} /> METAR / TAF
                </button>
                <button
                  type="button"
                  className="efb-pill-btn"
                  onClick={() => {
                    setStage("briefing");
                    setBriefFilter("ofp");
                  }}
                >
                  <FileText size={14} /> Full OFP
                </button>
                <button type="button" className="efb-pill-btn" onClick={() => setStage("map")}>
                  <MapIcon size={14} /> Interactive Map
                </button>
                <button type="button" className="efb-pill-btn" onClick={() => setStage("checklist")}>
                  <CheckSquare size={14} /> Auto Checklist
                </button>
                {view === "idle" && (
                  <button type="button" className="efb-pill-btn" disabled={busy} onClick={onRefreshDispatch}>
                    <RefreshCw size={13} /> Refresh Dispatch
                  </button>
                )}
              </div>

              <div className="row" style={{ flex: "0 0 auto" }}>
                {view === "idle" ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ height: 36, minHeight: 36 }}
                    disabled={busy || (preflight !== null && !preflight.canStart)}
                    onClick={onStartFlight}
                  >
                    <Plane size={14} /> Start Flight Tracking
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      style={{ height: 36, minHeight: 36 }}
                      disabled={busy}
                      onClick={onFinishFlight}
                    >
                      Finish &amp; File PIREP
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ height: 36, minHeight: 36 }}
                      disabled={busy}
                      onClick={onCancelFlight}
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </div>

            {view === "idle" && preflight && (
              <div className="efb-card" style={{ padding: "10px 16px" }}>
                <div
                  className="status-row"
                  style={{ cursor: "pointer" }}
                  onClick={() => setShowPreflightDetails((v) => !v)}
                >
                  <span
                    className={`badge ${
                      preflight.blockerCount > 0 ? "danger" : preflight.warningCount > 0 ? "warn" : "ok"
                    }`}
                  >
                    {preflight.blockerCount > 0
                      ? `${preflight.blockerCount} Pre-Flight Blocker(s)`
                      : preflight.warningCount > 0
                        ? `Ready · ${preflight.warningCount} warning${preflight.warningCount > 1 ? "s" : ""}`
                        : "All Pre-Flight Checks Passed"}
                  </span>
                  <span className="muted">{showPreflightDetails ? "Hide details" : "Show pre-flight checks"}</span>
                </div>
                {showPreflightDetails && (
                  <div style={{ marginTop: 4 }}>
                    {preflight.items.map((item) => (
                      <div key={item.id} className="list-row">
                        <span>
                          <strong>{item.label}:</strong> {item.detail}
                        </span>
                        <span className={`badge ${item.severity === "block" ? "danger" : item.severity === "warn" ? "warn" : "ok"}`}>
                          {item.severity.toUpperCase()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="efb-bento-top tabular">
              <div className="efb-card">
                <div className="efb-card-head">
                  <span>Flight #</span>
                  <Plane size={15} />
                </div>
                <div className="efb-big">{dispatch?.callsign ?? "—"}</div>
                <div className="efb-kv-grid">
                  <div>
                    <div className="metric-label">Aircraft</div>
                    <strong>{dispatch?.aircraft?.icao ?? "—"}</strong>
                  </div>
                  <div>
                    <div className="metric-label">Reg</div>
                    <strong>{dispatch?.aircraft?.registration ?? "—"}</strong>
                  </div>
                  <div>
                    <div className="metric-label">Stand</div>
                    <strong>{detectedStand ? detectedStand.split("·").pop()?.trim() : "—"}</strong>
                  </div>
                </div>
              </div>

              <div className="efb-card">
                <div className="efb-card-head">
                  <span>From → To</span>
                  <Navigation size={15} />
                </div>
                <div className="status-row">
                  <div>
                    <div className="efb-big">{dispatch?.departure.icao ?? "----"}</div>
                    <div className="route-proc">
                      {[
                        dispatch?.simbrief.departure_rwy ? `RWY ${dispatch.simbrief.departure_rwy}` : "",
                        dispatch?.simbrief.sid ? dispatch.simbrief.sid : "",
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Departure"}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="efb-big">{dispatch?.arrival.icao ?? "----"}</div>
                    <div className="route-proc">
                      {[
                        dispatch?.simbrief.star ? dispatch.simbrief.star : "",
                        dispatch?.simbrief.arrival_rwy ? `RWY ${dispatch.simbrief.arrival_rwy}` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Arrival"}
                    </div>
                  </div>
                </div>
                {progress && (
                  <div className="stack" style={{ gap: 4 }}>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${progress.pct}%` }} />
                    </div>
                    <div className="status-row muted" style={{ fontSize: 11 }}>
                      <span>{progress.pct}% · {progress.remNm} NM rem</span>
                      <span>ALTN {dispatch?.alternate_icao ?? "—"}</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="efb-card">
                <div className="efb-card-head">
                  <span>Date &amp; Schedule</span>
                  <Calendar size={15} />
                </div>
                <div className="efb-big">{todayStr}</div>
                <div className="efb-kv-grid">
                  <div>
                    <div className="metric-label">STD / STA</div>
                    <strong>{ls?.std_utc ?? fmtUtc(oooi.out_utc)} / {ls?.sta_utc ?? fmtUtc(oooi.in_utc)}</strong>
                  </div>
                  <div>
                    <div className="metric-label">Flight Time</div>
                    <strong>
                      {(ls?.ete_min ?? dispatch?.simbrief.planned_flight_time_min)
                        ? `${Math.floor((ls?.ete_min ?? dispatch?.simbrief.planned_flight_time_min ?? 0) / 60)}h ${(ls?.ete_min ?? dispatch?.simbrief.planned_flight_time_min ?? 0) % 60}m`
                        : "—"}
                    </strong>
                  </div>
                  <div>
                    <div className="metric-label">Cruise / ISA</div>
                    <strong>
                      {dispatch?.simbrief.cruise_fl ? `FL${dispatch.simbrief.cruise_fl}` : "—"}
                      {ls?.avg_temp_dev_c != null ? ` · ${ls.avg_temp_dev_c >= 0 ? "+" : ""}${ls.avg_temp_dev_c}°C` : ""}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            <div className="efb-bento-mid tabular">
              <div className="efb-card">
                <div className="efb-card-head">
                  <span>SimBrief Loadsheet &amp; Weights</span>
                  <span>CI {ls?.cost_index ?? "—"} · {ls?.air_distance_nm ? `${ls.air_distance_nm} NM` : `AIRAC ${airacCycle}`}</span>
                </div>
                <div className="efb-kv-grid">
                  <div>
                    <div className="metric-label">Passengers</div>
                    <div className="metric-value">{ls?.pax_count ?? "—"}</div>
                  </div>
                  <div>
                    <div className="metric-label">Cargo</div>
                    <div className="metric-value">{fmtW(ls?.cargo)}</div>
                  </div>
                  <div>
                    <div className="metric-label">Payload</div>
                    <div className="metric-value">{fmtW(ls?.payload)}</div>
                  </div>
                  <div>
                    <div className="metric-label">Est ZFW</div>
                    <div className="metric-value">{fmtW(ls?.est_zfw)}</div>
                  </div>
                  <div>
                    <div className="metric-label">Est TOW</div>
                    <div className="metric-value">{fmtW(ls?.est_tow)}</div>
                  </div>
                  <div>
                    <div className="metric-label">Est LDW</div>
                    <div className="metric-value">{fmtW(ls?.est_ldw)}</div>
                  </div>
                </div>
              </div>

              <div className="efb-card">
                <div className="efb-card-head">
                  <span>SimBrief Fuel Order</span>
                  <Fuel size={15} />
                </div>
                <div className="efb-kv-grid">
                  <div>
                    <div className="metric-label">Fuel Required (Block)</div>
                    <div className="metric-value">{fmtW(ls?.fuel_block)}</div>
                  </div>
                  <div>
                    <div className="metric-label">Trip Fuel</div>
                    <div className="metric-value">{fmtW(ls?.fuel_trip)}</div>
                  </div>
                  <div>
                    <div className="metric-label">Taxi Fuel</div>
                    <div className="metric-value">{fmtW(ls?.fuel_taxi)}</div>
                  </div>
                  <div>
                    <div className="metric-label">Reserve / Altn</div>
                    <div className="metric-value">{fmtW(ls?.fuel_reserve)}</div>
                    <div className="muted">ALTN {fmtW(ls?.fuel_alternate)}</div>
                  </div>
                  <div>
                    <div className="metric-label">Takeoff / Landing</div>
                    <div className="metric-value">{fmtW(ls?.fuel_takeoff)}</div>
                    <div className="muted">LDG {fmtW(ls?.fuel_landing)}</div>
                  </div>
                  <div>
                    <div className="metric-label">Onboard / Avg Wind</div>
                    <div className="metric-value">{Math.round(sim.fuel_kg).toLocaleString()} kg</div>
                    <div className="muted">
                      {ls?.avg_wind_dir != null && ls?.avg_wind_spd != null
                        ? `${String(ls.avg_wind_dir).padStart(3, "0")}° / ${ls.avg_wind_spd} kt`
                        : `Extra ${fmtW(ls?.fuel_extra)}`}
                    </div>
                  </div>
                </div>
              </div>
            </div>
              </>
            )}
          </div>
        )}

        {/* 2. BRIEFING STAGE (Skybook Airport Sidebar + METAR/TAF Raw|Decode + OFP + Hoppie) */}
        {stage === "briefing" && (
          <div className="efb-briefing">
            <aside className="efb-apt-list">
              <div className="status-row" style={{ padding: "4px 6px" }}>
                <strong style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".05em" }}>Airfields</strong>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 26, minHeight: 26, padding: "0 8px", fontSize: 11 }}
                  onClick={onRefreshMetars}
                >
                  <RefreshCw size={12} />
                </button>
              </div>
              {briefAirports.map((a) => {
                const m = metars.find((x) => x.icao === a.icao);
                const cat = m ? decodeMetar(m.raw).flightCategory : "UNK";
                return (
                  <button
                    key={a.icao}
                    type="button"
                    className={`efb-apt-item ${activeBriefIcao === a.icao ? "active" : ""}`}
                    onClick={() => setSelectedAirport(a.icao)}
                  >
                    <span className={`wx-dot ${cat}`} title={cat} />
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: "block", fontSize: 13 }}>{a.icao}</strong>
                      <span className="muted" style={{ fontSize: 11 }}>{a.role} · {cat}</span>
                    </div>
                  </button>
                );
              })}
            </aside>

            <div className="efb-brief-main">
              <div className="status-row" style={{ flexWrap: "wrap" }}>
                <div className="efb-quick-pills">
                  {(
                    [
                      ["summary", "Summary"],
                      ["metar", "METAR"],
                      ["taf", "TAF"],
                      ["ofp", "SimBrief OFP"],
                      ["hoppie", `Hoppie (${hoppieMessages.length})`],
                    ] as Array<[BriefFilter, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`efb-pill-btn ${briefFilter === id ? "active" : ""}`}
                      onClick={() => setBriefFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {(briefFilter === "summary" || briefFilter === "metar") && (
                  <div className="seg-toggle">
                    <button
                      type="button"
                      className={wxMode === "raw" ? "active" : ""}
                      onClick={() => setWxMode("raw")}
                    >
                      Raw
                    </button>
                    <button
                      type="button"
                      className={wxMode === "decode" ? "active" : ""}
                      onClick={() => setWxMode("decode")}
                    >
                      Decode
                    </button>
                  </div>
                )}
              </div>

              {(briefFilter === "summary" || briefFilter === "metar") && (
                <div className="efb-card">
                  <div className="efb-card-head">
                    <span>METAR · {activeBriefIcao ?? "—"}</span>
                    {decodedActive && <span className={`badge ${decodedActive.flightCategory === "VFR" ? "ok" : decodedActive.flightCategory === "MVFR" ? "warn" : "danger"}`}>{decodedActive.flightCategory}</span>}
                  </div>
                  {!activeMetar ? (
                    <div className="muted">Click the refresh icon on the left to load live METAR &amp; TAF.</div>
                  ) : wxMode === "raw" ? (
                    <div className="metar-line" style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>
                      {activeMetar.raw}
                    </div>
                  ) : (
                    <div className="efb-kv-grid tabular">
                      <div><div className="metric-label">Wind</div><strong>{decodedActive?.wind}</strong></div>
                      <div><div className="metric-label">Visibility</div><strong>{decodedActive?.visibility}</strong></div>
                      <div><div className="metric-label">Altimeter</div><strong>{decodedActive?.qnh}</strong></div>
                      <div><div className="metric-label">Clouds</div><strong>{decodedActive?.clouds}</strong></div>
                      <div><div className="metric-label">Temp / Dew</div><strong>{decodedActive?.tempDew}</strong></div>
                      <div><div className="metric-label">Category</div><strong>{decodedActive?.flightCategory}</strong></div>
                    </div>
                  )}
                </div>
              )}

              {(briefFilter === "summary" || briefFilter === "taf") && (
                <div className="efb-card">
                  <div className="efb-card-head">
                    <span>TAF · {activeBriefIcao ?? "—"}</span>
                  </div>
                  <div className="metar-line" style={{ fontFamily: "ui-monospace, Consolas, monospace", whiteSpace: "pre-wrap" }}>
                    {activeMetar?.taf || "No TAF available for this airport (click Refresh to query aviationweather.gov)."}
                  </div>
                </div>
              )}

              {(briefFilter === "summary" || briefFilter === "ofp") && dispatch && (
                <div className="efb-card">
                  <div className="efb-card-head">
                    <span>SimBrief ATC Flight Plan Route</span>
                    <span>{dispatch.simbrief.waypoints?.length ?? 0} waypoints</span>
                  </div>
                  <div className="metar-line" style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>
                    {dispatch.simbrief.route || "No SimBrief route string available."}
                  </div>
                </div>
              )}

              {briefFilter === "ofp" && dispatch && (
                <div className="efb-card">
                  <div className="status-row" style={{ flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: ".05em" }}>
                      Full SimBrief OFP Document
                    </strong>
                    <div className="row" style={{ flex: "0 0 auto", alignItems: "center", gap: 6 }}>
                      <input
                        style={{ width: 170, height: 30, borderRadius: 8, border: "1px solid var(--pilot-border)", padding: "0 9px", background: "var(--pilot-surface-subtle)", color: "var(--pilot-ink)", fontSize: 12 }}
                        placeholder="Filter OFP lines…"
                        value={ofpSearch}
                        onChange={(e) => setOfpSearch(e.target.value)}
                      />
                      {dispatch.simbrief.ofp_text && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ height: 30, minHeight: 30, padding: "0 10px", fontSize: 11 }}
                          onClick={() => {
                            void navigator.clipboard.writeText(dispatch.simbrief.ofp_text ?? "");
                            setOfpCopied(true);
                            window.setTimeout(() => setOfpCopied(false), 1800);
                          }}
                        >
                          <Copy size={12} /> {ofpCopied ? "Copied" : "Copy OFP"}
                        </button>
                      )}
                    </div>
                  </div>
                  {dispatch.simbrief.ofp_text ? (
                    <pre
                      className="metar-line"
                      style={{
                        margin: 0,
                        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
                        fontSize: 11.5,
                        lineHeight: 1.45,
                        whiteSpace: "pre",
                        overflowX: "auto",
                        maxHeight: 460,
                        overflowY: "auto",
                      }}
                    >
                      {ofpSearch.trim()
                        ? dispatch.simbrief.ofp_text
                            .split("\n")
                            .filter((line) => line.toLowerCase().includes(ofpSearch.trim().toLowerCase()))
                            .join("\n") || "No matching lines."
                        : dispatch.simbrief.ofp_text}
                    </pre>
                  ) : (
                    <div className="muted">
                      Full OFP document not available for this flight yet — click Refresh after generating a SimBrief OFP.
                    </div>
                  )}
                </div>
              )}

              {briefFilter === "hoppie" && (
                <div className="efb-card">
                  <div className="efb-card-head">
                    <span>Hoppie AOC · CPDLC · D-ATIS</span>
                    <span>{hoppieLogon.trim() ? "Connected" : "Logon Required"}</span>
                  </div>
                  {!hoppieLogon.trim() ? (
                    <div className="muted">
                      Enter your Hoppie logon code in Preferences (gear icon) to enable Cockpit Loadsheet, Arrival Gate Telex, D-ATIS, and CPDLC replies.
                    </div>
                  ) : (
                    <>
                      <div className="efb-quick-pills">
                        <button
                          type="button"
                          className="efb-pill-btn"
                          onClick={async () => {
                            await onPollHoppie();
                            setHoppieNotice("Inbox polled.");
                          }}
                        >
                          Poll Inbox
                        </button>
                        {dispatch?.departure.icao && (
                          <button
                            type="button"
                            className="efb-pill-btn"
                            onClick={async () => {
                              await onRequestDatis(dispatch.departure.icao);
                              setHoppieNotice(`Requested ${dispatch.departure.icao} D-ATIS.`);
                            }}
                          >
                            D-ATIS {dispatch.departure.icao}
                          </button>
                        )}
                        {dispatch?.arrival.icao && (
                          <button
                            type="button"
                            className="efb-pill-btn"
                            onClick={async () => {
                              await onRequestDatis(dispatch.arrival.icao);
                              setHoppieNotice(`Requested ${dispatch.arrival.icao} D-ATIS.`);
                            }}
                          >
                            D-ATIS {dispatch.arrival.icao}
                          </button>
                        )}
                        {dispatch && (
                          <button
                            type="button"
                            className="efb-pill-btn"
                            onClick={async () => {
                              await onSendLoadsheetTelex();
                              setHoppieNotice("Final Loadsheet sent to cockpit MCDU.");
                            }}
                          >
                            Send Loadsheet to Cockpit
                          </button>
                        )}
                      </div>

                      <div className="row">
                        <input
                          style={{ maxWidth: 110, height: 36, borderRadius: 9, border: "1px solid var(--pilot-border)", padding: "0 10px", background: "var(--pilot-surface-subtle)", color: "var(--pilot-ink)" }}
                          value={telexTo}
                          onChange={(e) => setTelexTo(e.target.value.toUpperCase())}
                          placeholder="TO (JGOOPS)"
                        />
                        <input
                          style={{ height: 36, borderRadius: 9, border: "1px solid var(--pilot-border)", padding: "0 10px", background: "var(--pilot-surface-subtle)", color: "var(--pilot-ink)" }}
                          value={telexBody}
                          onChange={(e) => setTelexBody(e.target.value)}
                          placeholder="Send company or pilot telex…"
                        />
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ height: 36, minHeight: 36, flex: "0 0 auto" }}
                          disabled={!telexBody.trim()}
                          onClick={async () => {
                            await onSendTelex(telexTo, telexBody);
                            setTelexBody("");
                            setHoppieNotice(`Telex sent to ${telexTo}.`);
                          }}
                        >
                          Send
                        </button>
                      </div>

                      {hoppieNotice && <div className="muted">{hoppieNotice}</div>}

                      {hoppieMessages.length === 0 ? (
                        <div className="muted">No Hoppie messages received yet.</div>
                      ) : (
                        hoppieMessages.slice(0, 15).map((h, i) => (
                          <div key={`hb-${i}`} className="metar-line stack" style={{ gap: 6 }}>
                            <div>
                              <strong>{h.from} ({h.type.toUpperCase()}):</strong> {h.packet}
                            </div>
                            {h.type.toLowerCase() === "cpdlc" && (
                              <div className="efb-quick-pills">
                                {(["WILCO", "ROGER", "STANDBY", "UNABLE"] as const).map((reply) => (
                                  <button
                                    key={reply}
                                    type="button"
                                    className="efb-pill-btn"
                                    style={{ padding: "4px 10px", fontSize: 11 }}
                                    onClick={async () => {
                                      await onSendCpdlcReply(h.from, reply, h.packet);
                                      setHoppieNotice(`Sent ${reply} to ${h.from}.`);
                                    }}
                                  >
                                    {reply}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        ))
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. INTERACTIVE MAP STAGE (Skybook Left Rail + Full-Bleed Map + Floating HUD) */}
        {stage === "map" && (
          <div className="efb-map-stage">
            <aside className="efb-map-rail">
              {(
                [
                  ["ofp", "OFP Route", FileText],
                  ["waypoints", "Waypoints", Compass],
                  ["airfields", "Airfields", Plane],
                  ["radios", "Radios", Radio],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  className={`efb-rail-btn ${mapPanel === id ? "active" : ""}`}
                  onClick={() => setMapPanel((cur) => (cur === id ? null : id))}
                >
                  <Icon size={15} /> {label}
                </button>
              ))}
            </aside>

            <div className="efb-map-canvas">
              <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
                {dispatch ? (
                  <FlightMap
                    theme={theme}
                    dispatch={dispatch}
                    sim={sim}
                    trackCoords={trackCoords}
                    airacAirports={airacAirports}
                    pmtilesUrl={pmtilesUrl}
                    cartoKey={cartoKey}
                    apiBaseUrl={apiBaseUrl}
                    apiKey={apiKey}
                    efbMode
                  />
                ) : (
                  <div className="muted" style={{ padding: 24 }}>No active dispatch loaded for map.</div>
                )}

                {mapPanel && (
                  <div className="efb-map-drawer">
                    <div className="status-row" style={{ marginBottom: 8 }}>
                      <strong style={{ fontSize: 12, textTransform: "uppercase" }}>{mapPanel}</strong>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 24, minHeight: 24, padding: "0 8px", fontSize: 11 }}
                        onClick={() => setMapPanel(null)}
                      >
                        Close
                      </button>
                    </div>
                    {mapPanel === "ofp" && (
                      <div className="metar-line" style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>
                        {dispatch?.simbrief.route || "No route string."}
                      </div>
                    )}
                    {mapPanel === "waypoints" && (
                      <div className="stack" style={{ gap: 0 }}>
                        {(dispatch?.simbrief.waypoints ?? []).slice(0, 40).map((w, i) => (
                          <div key={`${w.ident}-${i}`} className="list-row tabular">
                            <strong>{w.ident}</strong>
                            <span className="muted">
                              {w.altitude_ft ? `FL${Math.round(w.altitude_ft / 100)} · ` : ""}
                              {w.lat.toFixed(2)}, {w.lon.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {mapPanel === "airfields" && (
                      <div className="stack" style={{ gap: 6 }}>
                        {briefAirports.map((a) => (
                          <div key={a.icao} className="list-row">
                            <strong>{a.icao}</strong>
                            <span className="muted">{a.role}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {mapPanel === "radios" && (
                      <div className="stack tabular" style={{ gap: 6 }}>
                        <div className="list-row"><span>COM1</span><strong>{sim.com1_mhz?.toFixed(3) ?? "---"}</strong></div>
                        <div className="list-row"><span>COM2</span><strong>{sim.com2_mhz?.toFixed(3) ?? "---"}</strong></div>
                        <div className="list-row"><span>NAV1</span><strong>{sim.nav1_mhz?.toFixed(2) ?? "---"}</strong></div>
                        <div className="list-row"><span>NAV2</span><strong>{sim.nav2_mhz?.toFixed(2) ?? "---"}</strong></div>
                        <div className="list-row"><span>XPDR</span><strong>{sim.squawk ?? "----"} · {xpdrLabel}</strong></div>
                      </div>
                    )}
                  </div>
                )}

                <div className="efb-map-hud tabular">
                  <span>ALT {Math.round(sim.altitude_msl_ft)} ft</span>
                  <span>·</span>
                  <span>GS {Math.round(sim.gs_kt)} kt</span>
                  <span>·</span>
                  <span>HDG {String(Math.round(sim.heading_true)).padStart(3, "0")}°</span>
                  {sim.wind_speed_kt != null && (
                    <>
                      <span>·</span>
                      <span>
                        W {String(Math.round(((sim.wind_dir_deg ?? 0) % 360 + 360) % 360)).padStart(3, "0")}°/{Math.round(sim.wind_speed_kt)}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {dispatch && <VerticalProfile dispatch={dispatch} sim={sim} />}
            </div>
          </div>
        )}

        {/* 4. AUTO L-VAR CHECKLIST STAGE */}
        {stage === "checklist" && (
          <div className="efb-summary">
            <div className="phase-pills">
              {CHECKLISTS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`phase-pill ${c.id === activeChecklist.id ? "active" : ""}`}
                  onClick={() => setSelectedChecklist(c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="status-row">
              <strong>{activeChecklist.label} Checklist · Auto L-Var &amp; SimVar Verified</strong>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 30, minHeight: 30, padding: "0 10px", fontSize: 11 }}
                onClick={() => {
                  setManual({});
                  setSelectedChecklist(null);
                }}
              >
                <RotateCcw size={12} /> Reset Manual
              </button>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              {activeChecklist.items.map((item) => {
                const autoOk = item.check(sim, departureMetrics);
                const hasManual = typeof manual[item.id] === "boolean";
                const done = hasManual ? manual[item.id] : autoOk;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`cl-row ${done ? "done" : ""}`}
                    onClick={() => setManual((prev) => ({ ...prev, [item.id]: !done }))}
                  >
                    <span className="cl-box">{done && <Check size={14} strokeWidth={3} />}</span>
                    <span style={{ flex: 1, textAlign: "left" }}>
                      <strong style={{ display: "block", fontSize: 13 }}>{item.label}</strong>
                      <span className="muted" style={{ fontSize: 11 }}>
                        {hasManual
                          ? "Manual override (tap to toggle)"
                          : autoOk
                            ? "Auto-verified from live aircraft telemetry"
                            : "Awaiting aircraft state or tap to check"}
                      </span>
                    </span>
                    <span className="row" style={{ flex: "0 0 auto", alignItems: "center", gap: 6 }}>
                      {autoOk && !hasManual && <span className="badge ok">AUTO</span>}
                      <span className="muted tabular" style={{ fontWeight: 700 }}>{item.expected}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 5. LOG STAGE */}
        {stage === "log" && (
          <div className="efb-summary">
            <div className="efb-card">
              <div className="efb-card-head">
                <span>Flight Milestones &amp; Rule Events</span>
                <span>Score {liveScore} pts</span>
              </div>
              {departureMetrics?.pushback_qnh_hpa != null && (
                <div className="list-row tabular">
                  <span>
                    Pushback QNH: <strong>{departureMetrics.pushback_qnh_hpa} hPa</strong>
                    {departureMetrics.metar_qnh_hpa != null ? ` (METAR Q${departureMetrics.metar_qnh_hpa})` : ""}
                  </span>
                  {departureMetrics.qnh_match != null && (
                    <span className={`badge ${departureMetrics.qnh_match ? "ok" : "warn"}`}>
                      {departureMetrics.qnh_match ? "MATCH" : "MISMATCH"}
                    </span>
                  )}
                </div>
              )}
              {landingMetrics?.touchdown_vs_fpm != null && (
                <div className="list-row tabular">
                  <span>Touchdown {landingMetrics.runway ? `RWY ${landingMetrics.runway}` : ""}</span>
                  <strong>
                    {Math.round(landingMetrics.touchdown_vs_fpm)} fpm · {(landingMetrics.touchdown_g_force ?? 1).toFixed(2)} G
                  </strong>
                </div>
              )}
              {ruleEvents.map((ev, i) => (
                <div key={`er-${i}`} className="list-row">
                  <span>{ev.rule_name}</span>
                  <span className={`badge ${ev.points >= 0 ? "ok" : "danger"} tabular`}>
                    {ev.points > 0 ? `+${ev.points}` : ev.points}
                  </span>
                </div>
              ))}
              {actionEvents.length === 0 && ruleEvents.length === 0 ? (
                <div className="muted">No rule flags or switch actions logged yet.</div>
              ) : (
                actionEvents
                  .slice(-40)
                  .reverse()
                  .map((ev, i) => (
                    <div key={`ea-${i}`} className="list-row">
                      <span>{ev.label} <strong>{ev.value}</strong></span>
                      <span className="muted tabular">{fmtUtc(ev.timestamp_utc)}Z</span>
                    </div>
                  ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* SKYBOOK-STYLE BOTTOM DOCK */}
      <nav className="efb-dock" aria-label="EFB Navigation">
        {(
          [
            ["summary", "Summary", LayoutGrid],
            ["briefing", "Briefing", CloudSun],
            ["map", "Map", MapIcon],
            ["checklist", "Checklist", ListChecks],
            ["log", `Log (${ruleEvents.length + actionEvents.length})`, FileText],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            className={`efb-dock-btn ${stage === id ? "active" : ""}`}
            onClick={() => {
              setStage(id);
              if (id === "briefing" && metars.length === 0) onRefreshMetars();
            }}
          >
            <Icon size={17} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
