import {useDeviceFlag} from "./DisplayMode";
import {PanelLeftOpen,PanelLeftClose,TicketsPlane} from "lucide-react";
import {Cabin} from "./Cabin";
import {UsersRound} from "lucide-react";
import {Comms} from "./Comms";
import type {RadioLink} from "./useRadio";
import {formatArrivalGateTelex,formatLoadsheetTelex,formatDebriefTelex} from "../services/hoppieService";
import {nearAirport as nearPlannedAirport} from "../services/workspaceGuidance";
import {PerformancePage,PhaseReadings,usePerformance} from "./PerformancePage";
import {ChartNoAxesCombined} from "lucide-react";
import "../styles/performance.css";
import {SimulatorMap} from "./SimulatorMap";
import type {AtisReport,AtisNetwork} from '../services/networkAtis';
import type {GroundLayout} from '../services/groundLayout';
import type {TaxiMapRoute} from '../services/taxiRoute';
import { Airframe, Sector } from "./Sector";
import {PlanningButton} from "./Trip6";
import { BookingWorkspace } from "./BookingWorkspace";
import type { BookingApi } from "../services/acarsApi";
import { ArrowRight, BookOpen, History, Send } from "lucide-react";
import {ConnectionHealth,type SiteContact,type MapContact} from "./ConnectionHealth";
import {phaseWorkspace} from "../services/workspaceGuidance";
import {FlightCoaching} from "./FlightCoaching";
import {useChecklistSelection,useManualChecklist} from "./useSavedChecklist";
import {aircraftChecklists} from "../data/checklists/catalog";
import {chooseChecklist,checklistReading,checklistStatus,checklistScope} from "../services/checklists";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Activity,
  Check,
  CloudSun,
  Compass,
  Copy,
  ExternalLink,
  FileText,
  Fuel,
  ListChecks,
  Map as MapIcon,
  Navigation,
  Plane,
  Radio,
  RefreshCw,
  RotateCcw,
  X,
  Search,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { overviewContext, metarObservation } from "./flightOverview";
import { BriefingWeather } from "./BriefingWeather";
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

type EfbStage = "cabin" | "comms" | "performance" | "summary" | "booking" | "briefing" | "map" | "checklist" | "log";
type BriefFilter = "summary" | "metar" | "taf" | "ofp" | "load";
type MapPanel = null | "ofp" | "waypoints" | "airfields" | "radios";

function fmtUtc(iso: string | null): string {
  if (!iso) return "--:--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--";
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

export interface TabletEfbViewProps {
  lan?: boolean;
  onOpenReplay:()=>void;
  onReplayAt?:(time:number)=>void;
  cabinRecord?:import("../engine/flightEngine").CabinRecord;
  replaySamples:number;
  siteContact:SiteContact;
  lastSimSample:number|null;
  ground?:Record<string,GroundLayout|null>;
  workspaceKey:string;
  ownPilotId:number;
  ownPirepId:string|null;
  onOpenApproach:()=>void;
  approachSamples:number;
  theme: "dark" | "light";
  view: "idle" | "active" | "finished";
  phase: FlightPhase;
  sim: SimSnapshot;
  dispatch: ActiveDispatch | null;
  bookingApi?: BookingApi | null;
  onBookingSuccess?: () => Promise<void>;
  siteDispatchUrl: string;
  preflight: PreflightReport | null;
  interrupted: PersistedFlightSession | null;
  oooi: OooiTimes;
  liveScore: number;
  submissionState?: "idle" | "submitting" | "failed";
  isDemo?: boolean;
  onAdvanceDemo?: () => void;
  detectedStand: string | null;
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
  onRefreshMetars: () => void | Promise<void>;
  radio?:RadioLink;
  atisReports?:AtisReport[];
  onRequestDatis: (icao: string, source:AtisNetwork|'Auto') => Promise<void>;
}

export function TabletEfbView({
  lan=false,
  onReplayAt,onOpenReplay,cabinRecord,replaySamples,siteContact,lastSimSample,
  ground,workspaceKey,
  ownPilotId,
  ownPirepId,
  onOpenApproach,
  approachSamples,
  theme,
  view,
  phase,
  liveScore,
  submissionState = "idle",
  isDemo = false,
  onAdvanceDemo,
  sim,
  dispatch,
  bookingApi = null,
  onBookingSuccess = async () => {},
  siteDispatchUrl,
  preflight,
  interrupted,
  oooi,
  detectedStand,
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
  radio,atisReports=[],onRequestDatis,
}: TabletEfbViewProps) {
  const [confirmAction, setConfirmAction] = useState<"file" | "cancel" | null>(null);
  const reportDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = reportDialog.current;
    if (confirmAction === "file" && view === "active" && !lan) {
      if (dialog && !dialog.open) dialog.showModal();
    } else if (dialog?.open) {
      dialog.close();
    }
  }, [confirmAction, view, lan]);

  const [healthOpen,setHealthOpen]=useState(false);
  const [mapHealth,setMapHealth]=useState<MapContact>({state:"unopened",success:null});
  const [mapRevision,setMapRevision]=useState(0);
  const [automatic,setAutomatic]=useState(true);
  const [groundAirport,setGroundAirport]=useState<"departure"|"arrival"|null>(null);
  const performance=usePerformance(dispatch,sim,phase,view==="active",oooi,departureMetrics);
  const suggestion=phaseWorkspace(phase,view==="active");
  const [folded,setFolded]=useDeviceFlag("opensim.rail.folded.v1");
  const rail=useRef<HTMLElement>(null);
  const [stage, setStage] = useState<EfbStage>("summary");
  useEffect(()=>{
    const reveal=()=>rail.current?.querySelector('[aria-current="page"]')?.scrollIntoView({block:"nearest",inline:"nearest"});
    reveal();
    window.addEventListener("resize",reveal);
    return ()=>window.removeEventListener("resize",reveal);
  },[stage,folded]);
  const latestUnread=radio?.unread.at(-1)?.id;
  const [toast,setToast]=useState<string>();
  useEffect(()=>{
    if(!latestUnread)return;
    setToast(latestUnread);
    const handle=setTimeout(()=>setToast(undefined),7000);
    return ()=>clearTimeout(handle);
  },[latestUnread]);
  const [compareWeather,setCompareWeather] = useState(true);
  const [briefFilter, setBriefFilter] = useState<BriefFilter>("summary");
  const [wxMode, setWxMode] = useState<"raw" | "decode">("decode");
  const [selectedAirport, setSelectedAirport] = useState<string | null>(null);
  const [weatherLoading,setWeatherLoading] = useState(false);
  const [weatherNotice,setWeatherNotice] = useState<string|null>(null);
  const [waypointSearch,setWaypointSearch] = useState("");
  const [profileVisible,setProfileVisible] = useState(()=>{try{return localStorage.getItem("opensim-efb-profile")!=="hidden";}catch{return true;}});
  const [copyNotice,setCopyNotice] = useState<string|null>(null);
  const refreshBriefWeather=async()=>{if(weatherLoading)return;setWeatherLoading(true);setWeatherNotice(null);try{await onRefreshMetars();}catch{setWeatherNotice("Weather could not be refreshed. Existing reports remain available.");}finally{setWeatherLoading(false);}};
  const copyBriefText=async(text:string,label:string)=>{try{await navigator.clipboard.writeText(text);setCopyNotice(`${label} copied.`);}catch{setCopyNotice("Copy failed. Select and copy the text manually.");}};
  const [mapPanel, setMapPanel] = useState<MapPanel>(null);
  const arriving=view==="active"&&["descent","approach","landing"].includes(phase);
  const arrivalIcao=dispatch?.arrival.icao;
  const wxRefresh=useRef(refreshBriefWeather);
  wxRefresh.current=refreshBriefWeather;
  useEffect(()=>{
    if(!arriving||!arrivalIcao||lan||isDemo)return;
    void wxRefresh.current();
    const timer=setInterval(()=>void wxRefresh.current(),900000);
    return ()=>clearInterval(timer);
  },[arriving,arrivalIcao,lan,isDemo]);
  useEffect(()=>{
    const open=(event:Event)=>{
      const {flight,tail}=(event as CustomEvent).detail;
      if(view==="idle"&&!lan&&!isDemo&&flight&&tail){setBriefFilter("ofp");setStage("briefing")}
    };
    window.addEventListener("opensim:planned",open);
    return ()=>window.removeEventListener("opensim:planned",open);
  },[view,lan,isDemo]);
  useEffect(()=>{setAutomatic(true);setGroundAirport(null)},[workspaceKey]);
  const [taxiView,setTaxiView]=useState<TaxiMapRoute|null>(null);
  useEffect(()=>{
    setTaxiView(null);
    const open=(event:Event)=>{
      const route=(event as CustomEvent<TaxiMapRoute>).detail;
      setTaxiView(route);
      setGroundAirport(route.inbound?'arrival':'departure');
      setStage('map');
      setMapPanel(null);
    };
    const reset=()=>setTaxiView(null);
    window.addEventListener('opensim:taxi-map',open);
    window.addEventListener('opensim:taxi-change',reset);
    return ()=>{
      window.removeEventListener('opensim:taxi-map',open);
      window.removeEventListener('opensim:taxi-change',reset);
    };
  },[workspaceKey]);
  useEffect(()=>{
    if(!automatic||!dispatch||!sim.connected||sim.is_slew||sim.is_paused||sim.metric_availability?.on_ground===false)return;
    if(sim.on_ground===false){
      if(view==="active"&&["climb","cruise","descent","approach","go_around"].includes(phase)){
        setGroundAirport(null);setTaxiView(null);
      }
      return;
    }
    if(!sim.on_ground||sim.metric_availability?.lat===false||sim.metric_availability?.lon===false)return;
    const side=["landing","taxi_in","shutdown"].includes(phase)?"arrival":"departure";
    if(nearPlannedAirport(sim.lat,sim.lon,dispatch[side]))setGroundAirport(side);
  },[automatic,dispatch,phase,sim,view]);
  const selection=useChecklistSelection(workspaceKey);
  const selectedChecklist=selection.value.phase;
  const setSelectedChecklist=(phase:string|null)=>selection.save({phase});
  const [ofpSearch, setOfpSearch] = useState("");
  const [showCompleted, setShowCompleted] = useState(false);
  const [showPreflightDetails, setShowPreflightDetails] = useState(false);

  const checklistType=selection.value.type;
  const detectedChecklist=useMemo(()=>chooseChecklist(aircraftChecklists,sim.aircraft_title??'',dispatch?.aircraft?.icao??'',sim.connected||isDemo),[sim.aircraft_title,sim.connected,isDemo,dispatch?.aircraft?.icao]);
  const checklist=aircraftChecklists.find(c=>c.id===checklistType)??detectedChecklist.checklist;
  const checklistSource=checklistType==='auto'?detectedChecklist.source:'Manually selected aircraft';
  const manualScope=checklistScope(dispatch?.flight_id,dispatch?.bid_id,dispatch?.aircraft?.registration,checklist.id,sim.aircraft_title??'',sim.simulator);
  const savedManual=useManualChecklist(workspaceKey,manualScope,checklist);
  const manual=savedManual.value;
  const activeChecklist = useMemo(() => {
    if (selectedChecklist) return checklist.groups.find(c=>c.id===selectedChecklist)??checklist.groups[0];
    return checklist.groups.find(c=>c.phases.includes(phase))??checklist.groups[0];
  }, [selectedChecklist, phase,checklist]);

  const checklistRows = activeChecklist.items.map(item => {
    const manualKey = activeChecklist.id + "." + item.id;
    const reading = checklistReading(item, sim, isDemo);
    const autoOk = reading === true;
    const hasManual = typeof manual[manualKey] === "boolean";
    return { item, manualKey, reading, autoOk, hasManual, ...checklistStatus(reading,manual[manualKey]) };
  });
  const phaseGroup=checklist.groups.find(c=>c.phases.includes(phase));
  const conflicts=checklistRows.filter(row=>row.conflict);
  const checkedCount = checklistRows.filter(row => row.done).length;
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
      list.push({ icao: dispatch.alternate_icao, name: airacAirports.find(a => a.icao === dispatch.alternate_icao)?.name ?? "Alternate airport", role: "Alternate" });
    }
    return list;
  }, [dispatch, airacAirports]);

  const activeBriefIcao = selectedAirport ?? briefAirports[0]?.icao ?? null;
  const activeMetar = metars.find((m) => m.icao === activeBriefIcao) ?? null;
  const selectedBriefAirport=briefAirports.find(a=>a.icao===activeBriefIcao);
  const observationActive=activeMetar ? metarObservation(activeMetar.raw) : null;
  const weatherTab=["summary","metar","taf"].includes(briefFilter);
  const ls = dispatch?.simbrief.loadsheet ?? null;
  const u = ls?.units ?? "kg";
  const fmtW = (v: number | null | undefined) => (v != null ? `${v.toLocaleString()} ${u}` : "—");
  const xpdrLabel = ["OFF", "STBY", "TEST", "ON", "ALT", "GND"][sim.transponder_mode ?? 1] ?? "STBY";
  const focus = overviewContext(phase, view === "active");
  const focusAirport = dispatch?.[focus.airport];
  const focusMetar = metars.find(entry => entry.icao === focusAirport?.icao);
  const observation = focusMetar ? metarObservation(focusMetar.raw) : null;
  const weatherSource = focusMetar?.source === "vatsim" ? "VATSIM METAR" : focusMetar?.source === "simbrief" ? "Saved SimBrief METAR" : "METAR · source unspecified";
  const hasReadings = sim.connected || isDemo;
  const openFocusBriefing = () => {
    setCompareWeather(false);
    if (focusAirport) setSelectedAirport(focusAirport.icao);
    setBriefFilter("metar");
    setStage("briefing");
    if (!focusMetar) onRefreshMetars();
  };

  return (
    <div className="efb-root deck-root" data-folded={folded}>
      {healthOpen&&<ConnectionHealth sim={sim} lastSample={lastSimSample} site={siteContact} map={mapHealth} metars={metars} demo={isDemo} busy={busy} onSite={onRefreshDispatch} onWeather={refreshBriefWeather} onMap={()=>{setMapRevision(v=>v+1);setStage("map");setHealthOpen(false);}} onClose={()=>setHealthOpen(false)}/>}
      <div className="deck-work">
      <div className="efb-stage" data-page={stage}>
        {stage!=="comms" && toast===latestUnread && !!radio?.unread.length && <button className="radio-alert" onClick={()=>setStage("comms")}>New message · {radio.unread.at(-1)?.from}</button>}
        {stage==="comms" && (!dispatch?<p className="brief-empty">Select a flight for communications.</p>:radio&&!lan&&!isDemo?
          <Comms key={radio.key} radio={radio} flight={dispatch}
            atis={<DatisPanel key={workspaceKey} reports={atisReports} departure={dispatch.departure.icao} arrival={dispatch.arrival.icao} readOnly={!radio.enabled||radio.busy} request={onRequestDatis}/>}
            company={[formatLoadsheetTelex(dispatch),formatArrivalGateTelex(dispatch,detectedStand||"NOT CONFIRMED",null),...(oooi.in_utc?[formatDebriefTelex(dispatch,oooi,landingMetrics?.touchdown_vs_fpm??null,landingMetrics?.touchdown_g_force??null,liveScore)]:[])]}/>
          :<section className="radio-page"><h2>Communications · read only</h2><DatisPanel reports={atisReports} readOnly request={onRequestDatis}/>{hoppieMessages.map((m,i)=><article key={i}>{m.from}<pre>{m.packet}</pre></article>)}</section>)}
        {stage==="cabin" && <Cabin key={String(ownPilotId)+apiBaseUrl+dispatch?.aircraft?.registration} scope={String(ownPilotId)+"@"+apiBaseUrl}
          layout={dispatch?.aircraft?.cabin_layout} record={cabinRecord} pax={ls?.pax_count??null} phase={phase} tail={dispatch?.aircraft?.registration}
          rate={landingMetrics?.touchdown_vs_fpm??null} live={view==="active"&&sim.connected&&!sim.is_paused&&!sim.is_slew} active={view==="active"}
          sign={sim.connected&&sim.metric_availability?.seatbelts_on!==false?sim.seatbelts_on??null:null} demo={isDemo}/>}
        {stage==="performance" && arriving&&dispatch&&<button type="button" className="arrival-brief" onClick={()=>{setCompareWeather(false);setSelectedAirport(dispatch.arrival.icao);setBriefFilter("summary");setStage("briefing")}}>
          <strong>{arrivalIcao} · {dispatch.simbrief.star||"Arrival"} · {dispatch.simbrief.arrival_rwy?"RWY "+dispatch.simbrief.arrival_rwy:"Runway unassigned"}</strong>
          <span>{metars.find(m=>m.icao===arrivalIcao)?.raw||"Review arrival weather"} ↗</span>
        </button>}
        {stage==="performance" && <PerformancePage data={performance} dispatch={dispatch} sim={sim} demo={isDemo} phase={phase} active={view==="active"} onMap={()=>setStage("map")}/>}
        {stage === "booking" && <BookingWorkspace key={String(ownPilotId)+'@'+apiBaseUrl} account={String(ownPilotId)+"@"+apiBaseUrl} airports={airacAirports} dark={theme==="dark"} api={bookingApi} blocked={view !== "idle" || !!interrupted || busy || isDemo || lan} onBooked={onBookingSuccess} />}
        {/* Flight overview: live state first, planning details on demand. */}
        {stage === "summary" && (
          <div className="efb-summary">
            {interrupted && view === "idle" && (
              <div className="efb-card interrupted-flight">
                <div className="status-row">
                  <span className="badge warn">
                    <RotateCcw size={13} /> Interrupted Flight · {interrupted.dispatch.callsign}
                  </span>
                  <span className="muted">
                    {interrupted.dispatch.departure.icao} → {interrupted.dispatch.arrival.icao} (last phase: {interrupted.phase})
                  </span>
                  <div className="resume-actions">
                    <button type="button" className="btn btn-primary" onClick={onResumeInterrupted}>
                      {interrupted.pending_finish_payload?"Retry upload":"Resume flight"}
                    </button>
                    <button type="button" className="btn btn-secondary" disabled={busy || !!interrupted.pending_finish_payload} onClick={onDiscardInterrupted}>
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
                  {lan?"Choose a flight on the connected PC.":bookingApi?"Explore schedules, free routes, missions and journeys.":"Choose a flight on your airline website, then refresh dispatch."}
                </p>
                {!lan && <div className="row" style={{ marginTop: 8 }}>
                  {bookingApi?<button type="button" className="btn btn-primary" onClick={() => setStage("booking")}>
                    Book a flight <Plane size={14} />
                  </button>:!isDemo&&siteDispatchUrl&&<button type="button" className="btn btn-primary" onClick={onOpenSiteDispatch}>Open airline schedule</button>}
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={onRefreshDispatch}>
                    <RefreshCw size={14} /> Refresh
                  </button>
                </div>}
              </div>
            ) : (
              <>
            {isDemo && view === "active" && onAdvanceDemo && <div className="efb-demo-control"><span>Demo data · no real flight is being tracked</span><button type="button" className="efb-pill-btn" onClick={onAdvanceDemo}>Advance demo phase</button></div>}
            <div className="efb-flight-toolbar">
              <h1>{view === "idle" ? "Preflight" : phase.replaceAll("_"," ")}</h1>
              <div className="efb-quick-pills">
                <button type="button" className="efb-pill-btn" onClick={onOpenApproach}><Navigation size={14}/>Approach</button>
                {(landingMetrics?.landing_count??0)>0&&<button type="button" className="efb-pill-btn" onClick={()=>setStage("log")}>Landing review</button>}
                <button
                  type="button"
                  className="efb-pill-btn"
                  onClick={() => {
                    setStage("briefing");
                    setCompareWeather(true); setBriefFilter("summary");
                    if (metars.length === 0) void refreshBriefWeather();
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
                {!lan && !isDemo && view==="idle" && dispatch?.aircraft && <PlanningButton flight={dispatch.flight_id} tail={dispatch.aircraft.id} disabled={busy||!!interrupted}/>}
                {!lan && view === "idle" && (
                  <button type="button" className="efb-pill-btn" disabled={busy} onClick={onRefreshDispatch}>
                    <RefreshCw size={13} /> Refresh Dispatch
                  </button>
                )}
              </div>

              {!lan && <div className="efb-flight-actions">
                {view === "idle" ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ height: 36, minHeight: 36 }}
                    disabled={busy || (preflight !== null && !preflight.canStart)}
                    onClick={onStartFlight}
                  >
                    Start flight <Play size={18} />
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn deck-cancel"
                      style={{ height: 36, minHeight: 36 }}
                      disabled={busy || submissionState !== "idle"}
                      onClick={() => submissionState==="idle"&&setConfirmAction("cancel")}
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>}
            </div>

            {view === "active" && confirmAction === "cancel" && (
              <section className="efb-confirm-action" aria-label="Confirm cancellation">
                <div><strong>Cancel this tracked flight?</strong><p>This ends tracking without filing a flight report.</p></div>
                <div className="efb-confirm-buttons">
                  <button type="button" className="btn btn-danger" disabled={busy} onClick={() => {setConfirmAction(null); onCancelFlight();}}>Confirm cancellation</button>
                  <button type="button" className="btn btn-secondary" onClick={() => setConfirmAction(null)}>Keep flying</button>
                </div>
              </section>
            )}
            {submissionState !== "idle" && <p className="efb-submission-state" role="status">{submissionState === "submitting" ? "Sending flight report · waiting for the airline response" : "Filing did not complete. Review the error above before retrying; no receipt is confirmed."}</p>}

            {view === "idle" && dispatch && <>
              <div className="sector-pair"><Airframe flight={dispatch} stand={detectedStand}/><Sector flight={dispatch}/></div>
              <div className="departure-grid">
            {view === "idle" && preflight && (
              <div className="departure-review">
                <button
                  className="efb-checks-toggle"
                  type="button"
                  aria-expanded={showPreflightDetails}
                  aria-controls="efb-preflight-details"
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
                        : "Before departure"}
                  </span>
                  <span>{showPreflightDetails ? "Hide details" : "View checks"}</span>
                </button>
                {!showPreflightDetails && <div className="check-preview">
                  {preflight.items.filter(item => item.severity !== "pass").concat(preflight.items.filter(item => item.severity === "pass")).slice(0,4).map(item =>
                    <span key={item.id} title={item.detail} className={item.severity}>
                      {item.severity === "pass" ? <Check size={19}/> : <b>{item.severity === "block" ? "Blocked" : "Review"}</b>}{item.label}
                    </span>)}
                </div>}
                {showPreflightDetails && (
                  <div id="efb-preflight-details" style={{ marginTop: 4 }}>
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

                <button className="check-next" type="button" onClick={()=>setStage("checklist")}>
                  <strong>{activeChecklist.label} checklist <ArrowRight size={20}/></strong>
                  <span>{checkedCount} of {activeChecklist.items.length} complete</span>
                  <progress value={checkedCount} max={activeChecklist.items.length || 1}/>
                </button>
              </div>
            </>}
            {view !== "idle" && <>
            <div className="efb-bento-top tabular tracking-overview">
              <div className="efb-card efb-aircraft-card">
                <div className="efb-card-head">
                  <span>Aircraft</span>
                  <Plane size={16} />
                </div>
                <div className="efb-big">{dispatch?.aircraft?.registration || "Unassigned"}</div>
                <div className="efb-kv-grid">
                  <div>
                    <div className="metric-label">Type</div>
                    <strong>{dispatch?.aircraft?.icao || "—"}</strong>
                  </div>
                  <div>
                    <div className="metric-label">Planned time</div>
                    <strong>{dispatch?.simbrief.planned_flight_time_min ? Math.floor(dispatch.simbrief.planned_flight_time_min / 60) + "h " + (dispatch.simbrief.planned_flight_time_min % 60) + "m" : "—"}</strong>
                  </div>
                  <div>
                    <div className="metric-label">Stand</div>
                    <strong>{detectedStand ? detectedStand.split("·").pop()?.trim() : "—"}</strong>
                  </div>
                </div>
              </div>

              <div className="efb-card efb-route-card">
                <div className="efb-card-head">
                  <span>{dispatch?.callsign} / {view === "active" ? phase.replaceAll("_", " ") : "Preflight"}</span>
                  <button className="route-map-link" type="button" onClick={() => setStage("map")}><MapIcon size={15}/> View map</button>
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
                  <div className="sector-line" aria-hidden="true">
                    <Plane size={24} style={{ left: (view === "active" && hasReadings && progress ? progress.pct : 0) + "%" }}/>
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
                <div className="sector-facts">
                  <div><span>{view === "active" ? "Direct remaining" : "Direct distance"}</span>
                    <strong>{progress && (view !== "active" || hasReadings) ? (view === "active" ? progress.remNm : progress.totalNm) + " NM" : "—"}</strong></div>
                  <div><span>Planned cruise</span><strong>{dispatch?.simbrief.cruise_fl ? "FL" + dispatch.simbrief.cruise_fl : "—"}</strong></div>
                  <div><span>Alternate</span><strong>{dispatch?.alternate_icao || "—"}</strong></div>
                </div>
              </div>

              <section className="efb-card efb-context-card" aria-label={focus.title}>
                <div className="efb-card-head"><span>{focus.title}</span><CloudSun size={18} /></div>
                <button type="button" className="efb-airport-link" onClick={openFocusBriefing}><strong>{focusAirport?.icao ?? "—"}</strong><span>{focusAirport?.name ?? "Select a flight"}</span><ExternalLink size={15} /></button>
                {focusMetar && observation ? <>
                  <p className="efb-weather-raw">{focusMetar.raw}</p>
                  <span className={`efb-weather-meta ${observation.stale ? "is-stale" : ""}`}>{weatherSource} · observed {fmtUtc(observation.iso)} UTC{observation.stale ? " · older than 90 min" : ""}</span>
                </> : <div className="efb-weather-empty"><span>{focusMetar ? "Observation time unavailable · open briefing for the report" : "Weather not loaded"}</span><button type="button" className="efb-pill-btn" onClick={onRefreshMetars}><RefreshCw size={13} /> {focusMetar ? "Retry weather" : "Load weather"}</button></div>}
              </section>
            </div>

            <section className="efb-live-readings tabular" aria-label="Live simulator readings">
              {view==="active"?<PhaseReadings landing={landingMetrics} data={performance} phase={phase} sim={sim} dispatch={dispatch} open={()=>setStage("performance")}/>:<>
              <div><span>Altitude</span><strong>{hasReadings ? Math.round(sim.altitude_msl_ft).toLocaleString() : "—"}<small> ft</small></strong></div>
              <div><span>Groundspeed</span><strong>{hasReadings ? Math.round(sim.gs_kt) : "—"}<small> kt</small></strong></div>
              <div><span>Vertical speed</span><strong>{hasReadings ? Math.round(sim.vs_fpm).toLocaleString() : "—"}<small> ft/min</small></strong></div>
              </>}
              <div className="efb-next-task"><span>{focus.task}</span><button type="button" className="efb-pill-btn" onClick={() => setStage("checklist")}><ListChecks size={16} /> {activeChecklist.label} checklist · {checkedCount}/{activeChecklist.items.length}</button></div>
            </section>
            <section className="deck-times" aria-label="Recorded milestones">
              <div><strong>Flight times</strong><small>UTC{onReplayAt&&replaySamples>0?" · Select a time to replay":""}</small></div>
              {([["Off blocks",oooi.out_utc],["Takeoff",oooi.off_utc],["Landing",oooi.on_utc],["On blocks",oooi.in_utc]] as const).map(([label,stamp])=>{
                const time=Date.parse(stamp??"");
                const recorded=Number.isFinite(time);
                return <button key={label} type="button" className={recorded?"recorded":""} disabled={!recorded||!onReplayAt||!replaySamples} onClick={()=>onReplayAt?.(time)}>
                  <span>{label}</span><b>{recorded?new Date(time).toISOString().slice(11,19):"—"}</b>
                </button>
              })}
            </section>
            </>}
              </>
            )}
          </div>
        )}

        {stage === "briefing" && (
          <div className={`efb-briefing ${weatherTab && !compareWeather ? "airport-detail" : "overview"}`}>
            <aside className="efb-apt-list" aria-label="Briefing airports">
              <div className="brief-sidebar-heading"><strong>Airports</strong><button type="button" className="icon-btn" aria-label="Refresh airport weather" disabled={weatherLoading} onClick={()=>void refreshBriefWeather()}><RefreshCw size={16}/></button></div>
              {briefAirports.map(a=>{const m=metars.find(x=>x.icao===a.icao);const cat=m && metarObservation(m.raw) ? decodeMetar(m.raw).flightCategory : "UNK";return <button key={`${a.role}-${a.icao}`} type="button" className={`efb-apt-item ${activeBriefIcao===a.icao?"active":""}`} aria-pressed={activeBriefIcao===a.icao} onClick={()=>setSelectedAirport(a.icao)}><span className={`wx-dot ${cat}`}/><span><strong>{a.icao}</strong><span>{a.role}</span><small>{a.name}</small></span></button>;})}
              {briefAirports.length===0 && <p className="brief-sidebar-empty">Choose a flight to load its airports.</p>}
            </aside>
            <div className="efb-brief-main">
              <header className="brief-header"><div><h1>{weatherTab ? compareWeather ? "Briefing" : activeBriefIcao ?? "Airport briefing" : briefFilter==="ofp" ? "Flight plan" : briefFilter==="load" ? "Loadsheet" : "Communications"}</h1><p>{weatherTab && !compareWeather ? selectedBriefAirport?.name ?? "Select an airport" : dispatch ? `${dispatch.callsign} · ${dispatch.departure.icao} → ${dispatch.arrival.icao}` : "No flight selected"}</p></div>{weatherTab && !compareWeather && <span className="brief-header-role">{selectedBriefAirport?.role ?? "Airport"}{observationActive?.stale ? " · older report" : ""}</span>}</header>
              <div className="brief-toolbar"><nav className="brief-navigation" aria-label="Briefing sections">{([["summary","Weather",CloudSun],["ofp","Flight plan",FileText],["load","Loadsheet",Fuel]] as const).map(([id,label,Icon])=><button type="button" key={id} className={id==="summary" ? weatherTab?"active":"" : briefFilter===id?"active":""} aria-current={(id==="summary"?weatherTab:briefFilter===id)?"page":undefined} onClick={()=>{setBriefFilter(id);if(id==="summary")setCompareWeather(true)}}><Icon size={17}/>{label}</button>)}</nav>{weatherTab && <div className="seg-toggle" role="group" aria-label="Weather presentation"><button type="button" aria-pressed={wxMode==="decode"} className={wxMode==="decode"?"active":""} onClick={()=>setWxMode("decode")}>Decoded</button><button type="button" aria-pressed={wxMode==="raw"} className={wxMode==="raw"?"active":""} onClick={()=>setWxMode("raw")}>Raw</button></div>}</div>
              {weatherNotice && <p role="status">{weatherNotice}</p>}
              {copyNotice && <p className="brief-copy-notice" role="status">{copyNotice}</p>}
              {weatherTab && compareWeather && <>
                <div className="weather-pair">
                  {briefAirports.slice(0,2).map(a=>{
                    const entry=metars.find(m=>m.icao===a.icao);
                    const obs=entry && metarObservation(entry.raw);
                    const wx=obs && entry ? decodeMetar(entry.raw) : null;
                    return <button key={a.role} type="button" className="station-report" onClick={()=>{setSelectedAirport(a.icao);setCompareWeather(false)}}>
                      <span>{a.role} / {a.icao}<ArrowRight size={20}/></span>
                      <strong>{a.name || a.icao}</strong>
                      <small>{obs ? fmtUtc(obs.iso)+" UTC"+(obs.stale?" · Older than 90 min":"") : "No timed observation"}</small>
                      {wx && wxMode==="decode" ? [["Wind",wx.wind],["Visibility",wx.visibility],["QNH",wx.qnh],["Cloud cover",wx.clouds]].map(([k,v])=><span key={k}>{k}<b>{v}</b></span>) :
                        <span>{entry?.raw || "Open airport weather"}</span>}
                    </button>
                  })}
                </div>
                <div className="weather-links">
                  <button type="button" className="efb-pill-btn" disabled={weatherLoading} onClick={()=>void refreshBriefWeather()}><RefreshCw size={17}/>Refresh weather</button>
                  {briefAirports.map(a=><button type="button" key={a.role} className="efb-pill-btn" onClick={()=>{setSelectedAirport(a.icao);setCompareWeather(false)}}>{a.icao} METAR &amp; TAF <ArrowRight size={15}/></button>)}
                </div>
              </>}
              {weatherTab && !compareWeather && <BriefingWeather airport={activeBriefIcao??"Airport"} entry={activeMetar} mode={wxMode} onRefresh={()=>void refreshBriefWeather()} refreshing={weatherLoading}/>}
              {briefFilter==="load" && (dispatch ? (
            <div className="efb-bento-mid efb-planning-row tabular">
              <details className="efb-card efb-plan-details">
                <summary className="efb-card-head">Schedule &amp; recorded times</summary>
                <div className="efb-kv-grid">
                  <div><div className="metric-label">Planned departure</div><strong>{ls?.std_utc ?? "—"} UTC</strong></div>
                  <div><div className="metric-label">Planned arrival</div><strong>{ls?.sta_utc ?? "—"} UTC</strong></div>
                  <div><div className="metric-label">Planned cruise</div><strong>{dispatch?.simbrief.cruise_fl ? `FL${dispatch.simbrief.cruise_fl}` : "—"}</strong></div>
                  {([ ["OUT", oooi.out_utc], ["OFF", oooi.off_utc], ["ON", oooi.on_utc], ["IN", oooi.in_utc] ] as const).map(([label, time]) => <div key={label}><div className="metric-label">Recorded {label}</div><strong>{time ? `${fmtUtc(time)} UTC` : "Not recorded"}</strong></div>)}
                </div>
              </details>
              <details className="efb-card efb-plan-details">
                <summary className="efb-card-head">
                  <span>Loadsheet &amp; weights</span>
                  <span>CI {ls?.cost_index ?? "—"} · {ls?.air_distance_nm ? `${ls.air_distance_nm} NM` : `AIRAC ${airacCycle}`}</span>
                </summary>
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
              </details>

              <details className="efb-card efb-plan-details">
                <summary className="efb-card-head">
                  <span>Fuel plan · SimBrief</span>
                  <Fuel size={15} />
                </summary>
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
                    <div className="metric-value">{sim.connected ? `${Math.round(sim.fuel_kg).toLocaleString()} kg` : "Not recorded"}</div>
                    <div className="muted">
                      {ls?.avg_wind_dir != null && ls?.avg_wind_spd != null
                        ? `${String(ls.avg_wind_dir).padStart(3, "0")}° / ${ls.avg_wind_spd} kt`
                        : `Extra ${fmtW(ls?.fuel_extra)}`}
                    </div>
                  </div>
                </div>
              </details>
            </div>
              ) : <p>Select a flight to view the loadsheet.</p>)}
              {briefFilter==="ofp" && !dispatch && <div className="brief-empty"><FileText size={32}/><h2>No flight plan selected</h2><p>Choose a flight before loading its SimBrief document.</p></div>}
              {briefFilter==="ofp" && dispatch && <>
                <section className="brief-route-section"><div className="brief-section-heading"><h2>ATC route</h2><button type="button" className="efb-pill-btn" disabled={!dispatch.simbrief.route} onClick={()=>void copyBriefText(dispatch.simbrief.route??"","Route")}><Copy size={14}/>Copy route</button></div><p className="brief-route-text">{dispatch.simbrief.route || "No route string in this flight plan."}</p><div className="brief-plan-facts"><span>Departure <strong>{dispatch.departure.icao}{dispatch.simbrief.departure_rwy ? ` · RWY ${dispatch.simbrief.departure_rwy}`:""}</strong></span><span>Arrival <strong>{dispatch.arrival.icao}{dispatch.simbrief.arrival_rwy ? ` · RWY ${dispatch.simbrief.arrival_rwy}`:""}</strong></span><span>Planned cruise <strong>{dispatch.simbrief.cruise_fl?`FL${dispatch.simbrief.cruise_fl}`:"Not recorded"}</strong></span></div></section>
                <section className="brief-document"><div className="brief-section-heading"><h2>Operational flight plan</h2>{dispatch.simbrief.ofp_text && <button type="button" className="efb-pill-btn" onClick={()=>void copyBriefText(dispatch.simbrief.ofp_text??"","OFP")}><Copy size={14}/>Copy document</button>}</div>{dispatch.simbrief.ofp_text ? <><label className="brief-search"><Search size={16}/><input aria-label="Find text in flight plan" placeholder="Find text in this document" value={ofpSearch} onChange={e=>setOfpSearch(e.target.value)}/>{ofpSearch && <button type="button" aria-label="Clear flight plan search" onClick={()=>setOfpSearch("")}><X size={15}/></button>}</label>{ofpSearch.trim() && <p className="brief-observation">Matching lines only · clear search to restore the complete document</p>}<pre className="brief-ofp">{ofpSearch.trim()?dispatch.simbrief.ofp_text.split("\n").filter(line=>line.toLowerCase().includes(ofpSearch.trim().toLowerCase())).join("\n")||"No matching lines.":dispatch.simbrief.ofp_text}</pre></> : <div className="brief-empty"><FileText size={30}/><strong>Document not received</strong><p>This app has not received the complete saved OFP yet. Refresh to check the airline. During tracking, only missing data for this same flight and aircraft can be loaded.</p><button type="button" className="efb-pill-btn" disabled={busy} onClick={onRefreshDispatch}><RefreshCw size={14}/>Refresh flight plan</button></div>}</section>
              </>}
            </div>
          </div>
        )}


        {stage === "map" && <div className="efb-map-workspace">
          <div className="map-workspace-toolbar"><select aria-label="Map area" value={automatic?"auto":groundAirport??"route"} onChange={e=>{setTaxiView(null);setAutomatic(e.target.value==="auto");if(e.target.value==="auto")return;setGroundAirport(e.target.value==="route"?null:e.target.value as "departure"|"arrival");}}><option value="auto">Auto · {groundAirport?dispatch?.[groundAirport].icao:"Route"}</option><option value="route">Flight route</option><option value="departure" disabled={dispatch?.departure.lat==null||dispatch.departure.lon==null}>Departure ground</option><option value="arrival" disabled={dispatch?.arrival.lat==null||dispatch.arrival.lon==null}>Arrival ground</option></select><button type="button" className="efb-pill-btn" disabled={!dispatch} onClick={onOpenApproach}><Navigation size={15}/>Approach</button><nav className="map-inspector-tabs" aria-label="Map information">{([["ofp","Route",FileText],["waypoints","Waypoints",Compass],["airfields","Airports",Plane],["radios","Radios",Radio]] as const).map(([id,label,Icon])=><button type="button" key={id} aria-pressed={mapPanel===id} aria-controls="map-inspector" className={mapPanel===id?"active":""} onClick={()=>setMapPanel(current=>current===id?null:id)}><Icon size={17}/>{label}</button>)}</nav><button type="button" className={`efb-pill-btn ${profileVisible?"active":""}`} aria-expanded={profileVisible} aria-controls="map-vertical-profile" onClick={()=>{const next=!profileVisible;setProfileVisible(next);try{localStorage.setItem("opensim-efb-profile",next?"shown":"hidden");}catch{}}}>{profileVisible?<ChevronDown size={16}/>:<ChevronUp size={16}/>}Vertical profile</button></div>
          <div className={`map-workspace-body ${mapPanel?"has-inspector":""}`}>
            <div className="efb-map-canvas"><div className="map-flight-canvas">{dispatch?<FlightMap key={mapRevision} workspaceKey={workspaceKey} taxiView={taxiView} ground={ground} groundAirport={groundAirport} onGroundChange={area=>{setAutomatic(false);setGroundAirport(area)}} onHealth={value=>setMapHealth(current=>({...value,success:value.success??current.success}))} ownPilotId={ownPilotId} ownPirepId={ownPirepId} theme={theme} dispatch={dispatch} sim={sim} trackCoords={trackCoords} airacAirports={airacAirports} pmtilesUrl={pmtilesUrl} cartoKey={cartoKey} apiBaseUrl={apiBaseUrl} apiKey={apiKey} efbMode/>:!lan&&!isDemo?<SimulatorMap sim={sim} track={trackCoords} demo={isDemo}/>:<div className="brief-empty"><MapIcon size={32}/><h2>No route selected</h2><p>Choose a flight to see its route and airport context.</p></div>}
              {dispatch && <div className="efb-map-hud tabular"><span>ALT {hasReadings?`${Math.round(sim.altitude_msl_ft).toLocaleString()} ft`:"—"}</span><span>GS {hasReadings?`${Math.round(sim.gs_kt)} kt`:"—"}</span><span>HDG {hasReadings?`${String(Math.round(sim.heading_true)).padStart(3,"0")}°`:"—"}</span>{hasReadings && sim.wind_speed_kt!=null && <span>Wind {sim.wind_dir_deg!=null?`${Math.round(sim.wind_dir_deg)}° / `:""}{Math.round(sim.wind_speed_kt)} kt</span>}</div>}
            </div>{dispatch && profileVisible && <div id="map-vertical-profile"><VerticalProfile isDemo={isDemo} dispatch={dispatch} sim={sim}/></div>}</div>
            {!mapPanel && dispatch && !groundAirport && <aside className="route-stats">
              <h2>{view==="active"?phase.replaceAll("_"," "):"Preflight"}</h2>
              <span>Direct to {dispatch.arrival.icao}</span>
              <strong>{progress && hasReadings ? progress.remNm+" NM" : "—"}</strong>
              <dl>
                <div><dt>Altitude</dt><dd>{hasReadings ? Math.round(sim.altitude_msl_ft).toLocaleString()+" ft":"—"}</dd></div>
                <div><dt>Groundspeed</dt><dd>{hasReadings ? Math.round(sim.gs_kt)+" kt":"—"}</dd></div>
                <div><dt>Direct ETA</dt><dd>{hasReadings && progress && sim.gs_kt>40 ? progress.etaUtc+" UTC" : "—"}</dd></div>
              </dl>
              <button type="button" className="efb-pill-btn" onClick={openFocusBriefing}><CloudSun size={18}/>{focusAirport?.icao} weather</button>
            </aside>}
            {mapPanel && <aside id="map-inspector" className="map-context-inspector" aria-label="Map inspector"><header><h2>{mapPanel==="ofp"?"Planned route":mapPanel==="airfields"?"Flight airports":mapPanel==="radios"?"Aircraft radios":"Route waypoints"}</h2><button type="button" className="icon-btn" aria-label="Close map inspector" onClick={()=>setMapPanel(null)}><X size={18}/></button></header>
              {mapPanel==="ofp" && <><p className="brief-observation">SimBrief flight plan</p><p className="brief-route-text">{dispatch?.simbrief.route||"No route string received."}</p><div className="map-plan-list"><span>Departure <strong>{dispatch?.departure.icao??"—"}</strong></span><span>Destination <strong>{dispatch?.arrival.icao??"—"}</strong></span><span>Alternate <strong>{dispatch?.alternate_icao??"Not recorded"}</strong></span><span>Planned cruise <strong>{dispatch?.simbrief.cruise_fl?`FL${dispatch.simbrief.cruise_fl}`:"Not recorded"}</strong></span></div><button type="button" className="efb-pill-btn" onClick={()=>{setBriefFilter("ofp");setStage("briefing");}}><FileText size={15}/>Open flight plan</button></>}
              {mapPanel==="waypoints" && <><label className="brief-search"><Search size={15}/><input aria-label="Search route waypoints" placeholder="Find a waypoint" value={waypointSearch} onChange={e=>setWaypointSearch(e.target.value)}/></label><p className="brief-observation">{dispatch?.simbrief.waypoints?.length??0} imported waypoints · planned values</p><ol className="map-waypoint-list">{(dispatch?.simbrief.waypoints??[]).filter(w=>w.ident.toLowerCase().includes(waypointSearch.trim().toLowerCase())).map((w,i)=><li key={`${w.ident}-${i}`}><strong>{w.ident}</strong><span>{w.altitude_ft!=null?`${Math.round(w.altitude_ft).toLocaleString()} ft planned`:"Altitude not recorded"}</span><small>{w.lat.toFixed(3)}, {w.lon.toFixed(3)}</small></li>)}</ol>{!(dispatch?.simbrief.waypoints??[]).some(w=>w.ident.toLowerCase().includes(waypointSearch.trim().toLowerCase())) && <p className="brief-empty">{waypointSearch?"No waypoint matches this search.":"No resolved waypoints were received. The map may show an airport-to-airport link."}</p>}</>}
              {mapPanel==="airfields" && <div className="map-airport-list">{briefAirports.map(a=><button type="button" key={`${a.role}-${a.icao}`} onClick={()=>{setCompareWeather(false);setSelectedAirport(a.icao);setBriefFilter("summary");setStage("briefing");if(!metars.some(m=>m.icao===a.icao))void refreshBriefWeather();}}><span>{a.role}</span><strong>{a.icao}</strong><span>{a.name}</span><small>Open airport briefing</small></button>)}{briefAirports.length===0 && <p className="brief-empty">No flight airports available.</p>}</div>}
              {mapPanel==="radios" && <><p className="brief-observation">{hasReadings?isDemo?"Demo simulator values":"Live simulator values":"Simulator disconnected · readings unavailable"}</p><div className="map-plan-list tabular">{([["COM1",sim.com1_mhz,3],["COM2",sim.com2_mhz,3],["NAV1",sim.nav1_mhz,2],["NAV2",sim.nav2_mhz,2]] as const).map(([label,value,digits])=><span key={label}>{label}<strong>{hasReadings && value!=null && value>0?`${value.toFixed(digits)} MHz`:"Not recorded"}</strong></span>)}<span>Transponder<strong>{hasReadings && sim.transponder_mode!=null?`${sim.squawk??"—"} · ${xpdrLabel}`:"Not recorded"}</strong></span></div></>}
            </aside>}
          </div>
        </div>}

        {/* 4. AUTO L-VAR CHECKLIST STAGE */}
        {stage === "checklist" && (
          <div className="efb-summary efb-checklist-page">
            <header className="checklist-bar">
              <h1>Checklist</h1>
              <select aria-label="Aircraft checklist" value={checklistType} onChange={event=>selection.save({type:event.target.value,phase:null})}><option value="auto">Automatic — {detectedChecklist.checklist.name}</option>{aircraftChecklists.map(c=><option key={c.id} value={c.id}>{c.icao==='ZZZZ'?'Generic':c.icao} · {c.name}</option>)}</select>
              <details className="checklist-info">
                <summary>{checklistSource}</summary>
                <p>Simulator readings update automatically. Verify manual items against your add-on procedures. {workspaceKey && "Manual progress saves on this device."}</p>
              </details>
              {(selection.error || savedManual.error || !workspaceKey) && (
                <p role="status" className={selection.error || savedManual.error ? "save-error" : "muted"}>
                  {selection.error || savedManual.error || "Select a flight to save checklist progress."}
                </p>
              )}
            </header>
            <div className="phase-pills">
              {checklist.groups.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`phase-pill ${c.id === activeChecklist.id ? "active" : ""}`}
                  aria-pressed={c.id === activeChecklist.id}
                  onClick={() => {setShowCompleted(false); setSelectedChecklist(c.id)}}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="status-row">
              <h2 className="checklist-phase-title">{activeChecklist.label}</h2>
              <div className="check-progress"><progress aria-label="Completed checks" value={checkedCount} max={activeChecklist.items.length || 1}/>{checkedCount} / {activeChecklist.items.length}</div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ height: 30, minHeight: 30, padding: "0 10px", fontSize: 11 }}
                onClick={() => {
                  savedManual.reset();
                  setSelectedChecklist(null);
                }}
              >
                <RotateCcw size={12} /> Reset Manual
              </button>
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <div className="guide-actions">
                {selectedChecklist && <button className="efb-pill-btn" type="button" onClick={()=>{setSelectedChecklist(null);setShowCompleted(false)}}>Follow flight phase{phaseGroup?" · "+phaseGroup.label:""}</button>}
                {checkedCount===checklistRows.length && !showCompleted && <strong role="status">All items checked</strong>}
                {conflicts.length>0 && <span role="status">{conflicts.length} manual {conflicts.length===1?"check conflicts":"checks conflict"} with live readings</span>}
              </div>
              {checklistRows.map(({item,manualKey,reading,autoOk,hasManual,done,conflict}) => {
                if (done && !showCompleted) return null;
                return (
                  <div key={item.id} className="guide-check">
                  <button
                    type="button"
                    className={`cl-row ${done ? "done" : ""}`}
                    aria-pressed={done}
                    onClick={() => conflict ? savedManual.clear(manualKey) : savedManual.set(manualKey,!done)}
                  >
                    <span className="cl-box">{done && <Check size={14} strokeWidth={3} />}</span>
                    <span style={{ flex: 1, textAlign: "left" }}>
                      <strong style={{ display: "block", fontSize: 13 }}>{item.label}</strong>
                      <span className="muted" style={{ fontSize: 11 }}>
                        {conflict ? "Live reading disagrees · tap to clear manual check" : hasManual
                          ? "Manual override (tap to toggle)"
                          : autoOk
                            ? isDemo ? "Demo aircraft reading" : "Auto-verified from live aircraft telemetry"
                            : !item.condition ? "Manual confirmation" : reading===null ? "Telemetry not available — confirm manually" : "Aircraft state does not match"}
                      </span>
                    </span>
                    <span className="row" style={{ flex: "0 0 auto", alignItems: "center", gap: 6 }}>
                      {autoOk && !hasManual && <span className="badge ok">{isDemo ? "DEMO" : "AUTO"}</span>}
                      <span className="muted tabular" style={{ fontWeight: 700 }}>{item.expected}</span>
                    </span>
                  </button>
                  {hasManual && item.condition && <button className="efb-pill-btn" type="button" aria-label={"Restore automatic check for "+item.label} onClick={()=>savedManual.clear(manualKey)}>Restore auto</button>}
                  </div>
                );
              })}
              {checkedCount > 0 && <button className="efb-pill-btn" type="button" aria-expanded={showCompleted} onClick={()=>setShowCompleted(v=>!v)}>{showCompleted ? "Hide completed" : "Show completed"} ({checkedCount})</button>}
            </div>
          </div>
        )}

        {/* 5. LOG STAGE */}
        {stage === "log" && (
          <div className="efb-summary efb-log-page">
            <header className="workspace-page-heading log-heading">
              <div><h1>Flight log</h1><p>{actionEvents.length} aircraft events · {ruleEvents.length} rule events</p></div>

            </header>
            <div className="log-layout"><section className="log-flight">
              <h2>{dispatch ? dispatch.departure.icao+" → "+dispatch.arrival.icao : "Flight history"}</h2>
              <span>{dispatch?.callsign} {dispatch?.aircraft?.registration}</span>
              <dl className="log-times">{([["Off blocks",oooi.out_utc],["Takeoff",oooi.off_utc],["Landing",oooi.on_utc],["On blocks",oooi.in_utc]] as const).map(([label,time])=><div key={label} className={time ? "recorded" : undefined}><dt>{label}</dt><dd className="tabular">{time ? `${fmtUtc(time)} UTC` : "Not recorded"}</dd></div>)}</dl>
              {!lan && <button type="button" className="btn btn-primary" disabled={!replaySamples} onClick={onOpenReplay}><Play size={16}/>Replay flight</button>}
            </section>
            <div className="log-events">
            <FlightCoaching input={{departure:departureMetrics,landing:landingMetrics,rules:ruleEvents,approachSamples}} demo={isDemo}/>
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
                <div className="log-empty"><ListChecks size={30} strokeWidth={1.4} aria-hidden="true"/><div><strong>No events recorded yet</strong><p>Milestones and aircraft activity appear as your flight progresses.</p></div></div>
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
            </div></div>
          </div>
        )}
      </div>

      {(view==="active"&&!lan||dispatch&&(!lan||suggestion.target==="briefing"||suggestion.target==="approach"))&&
        <footer className="deck-actions" aria-label="Flight actions">
          <div className="deck-phase">
            <strong key={phase}>{view==="active"?phase.replaceAll("_"," "):"Preflight"}</strong>
            <span>{view==="active"?(sim.connected?(sim.is_paused?"Simulator paused":sim.metric_availability?.gs_kt!==false&&Number.isFinite(sim.gs_kt)?Math.round(sim.gs_kt)+" kt GS":""):"Simulator offline"):dispatch?.aircraft?.registration}</span>
          </div>
        {dispatch&&(!lan || !suggestion.target.startsWith("ground"))&&<button type="button" className="phase-suggestion" onClick={()=>{if(suggestion.target==="approach")onOpenApproach();else if(suggestion.target==="briefing"){setCompareWeather(false);setSelectedAirport(dispatch.arrival.icao);setBriefFilter("summary");setStage("briefing");}else{setAutomatic(false);setGroundAirport(suggestion.target==="ground-departure"?"departure":"arrival");setStage("map");}}}><Navigation size={17}/><span>{suggestion.label}</span></button>}
        {!lan&&view==="active"&&phase==="shutdown"&&<button type="button" onClick={onOpenReplay}><History size={17}/>Debrief</button>}
        {!lan && view === "active" && (
          <button type="button" className="efb-report-submit" disabled={busy || submissionState === "submitting"}
            aria-haspopup="dialog" onClick={() => setConfirmAction("file")}>
            <Send size={20} aria-hidden="true"/>
            <span>{submissionState === "submitting" ? "Sending…" : submissionState === "failed" ? "Retry upload" : "Submit flight"}</span>
          </button>
        )}
        </footer>}
      </div>
      {/* Stable, labelled navigation across every flight stage. */}
      <dialog ref={reportDialog} className="efb-report-dialog" aria-labelledby="report-title" aria-describedby="report-description" onClose={() => setConfirmAction(null)}>
        <h2 id="report-title">Submit flight report?</h2>
        <p id="report-description">{oooi.in_utc ? "Send this flight and its recorded telemetry to your airline." : "In-block time has not been recorded. You can keep flying or finish and send the report now."}</p>
        <div className="efb-confirm-buttons">
          <button type="button" autoFocus className="btn btn-secondary" onClick={() => setConfirmAction(null)}>Keep flying</button>
          <button type="button" className="btn btn-primary" disabled={busy || view !== "active"} onClick={() => {setConfirmAction(null); onFinishFlight();}}>Confirm &amp; send</button>
        </div>
      </dialog>
      <nav className="efb-dock" aria-label="EFB Navigation" ref={rail}>
        <button type="button" className="efb-dock-btn deck-fold" aria-expanded={!folded} aria-label={folded?"Expand navigation":"Collapse navigation"}
          title={folded?"Expand navigation":"Collapse navigation"} onClick={()=>setFolded(!folded)}>
          {folded?<PanelLeftOpen size={19}/>:<PanelLeftClose size={19}/>}<span>Collapse</span>
        </button>
        {(
          [
            ["summary", "Flight", Plane],
            ["booking", "Book", TicketsPlane],
            ["briefing", "Briefing", BookOpen],
            ["map", "Map", MapIcon],
            ["performance","Perf",ChartNoAxesCombined],
            ["cabin","Cabin",UsersRound],
            ["comms",radio?.unread.length?"Comms · "+radio.unread.length:"Comms",Radio],

            ["checklist", "Checklist", ListChecks],
            ["log", "Log", History],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            aria-label={label}
            title={label}
            type="button"
            className={`efb-dock-btn ${id==="comms"&&radio?.unread.length?"has-unread":""} ${stage === id ? "active" : ""}`}
            aria-current={stage === id ? "page" : undefined}
            onClick={() => {
              setStage(id);
              if (id === "briefing" && metars.length === 0) onRefreshMetars();
            }}
          >
            <Icon size={20} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
        {!lan && <button type="button" className={`efb-dock-btn ${healthOpen?"active":""}`} aria-label="System connections" title="System connections" aria-expanded={healthOpen} onClick={()=>setHealthOpen(v=>!v)}><Activity size={17}/><span>System</span></button>}
      </nav>
    </div>
  );
}

function DatisPanel({reports,departure,arrival,readOnly,request}:{
 reports:AtisReport[];departure?:string;arrival?:string;readOnly:boolean;request:TabletEfbViewProps['onRequestDatis']
}){
 const [source,setSource]=useState<AtisNetwork|'Auto'>('Auto');
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');
 async function load(icao:string){
   setBusy(true);setNotice('Checking '+icao+'…');
   try{await request(icao,source);setNotice('');}
   catch(e){setNotice(typeof e==='string'?e:e instanceof Error?e.message:'ATIS unavailable.');}
   finally{setBusy(false);}
 }
 return <section aria-label="Digital ATIS">
   {!readOnly && <div className="efb-quick-pills"><label>D-ATIS source <select disabled={busy} value={source} onChange={e=>setSource(e.target.value as typeof source)}>
     {(['Auto','IVAO','VATSIM'] as const).map(n=><option key={n}>{n}</option>)}
   </select></label>
   {[...new Set([departure,arrival])].map(icao=>icao && <button className="efb-pill-btn" type="button" key={icao} disabled={busy} onClick={()=>void load(icao)}>D-ATIS {icao}</button>)}</div>}
   {notice && <p role="status">{notice}</p>}
   {reports.map(r=><article key={r.icao}><strong>{r.icao} · {r.network}</strong> <small>Retrieved {r.received.slice(11,19)} UTC</small><p style={{whiteSpace:'pre-line'}}>{r.text}</p></article>)}
 </section>;
}
