import {FlightRecovery} from "./components/FlightRecovery";
import {recoveryIdentity,submissionReceipts,submitSavedRecording,type SubmissionReceipt} from "./services/flightRecovery";
import {LocalReplay} from "./components/LocalReplay";
import {BriefingRevision} from "./components/BriefingRevision";
import {briefingChanges,briefingSignature,canAcceptRevision,sameDispatch} from "./services/briefingRevision";
import type {SiteContact} from "./components/ConnectionHealth";
import {needsBriefingRefresh,refreshFlightDispatch} from "./services/dispatchRefresh";
import {ApproachWorkspace} from "./components/ApproachWorkspace";
import {FlightCoaching} from "./components/FlightCoaching";
import {SupportExport} from "./components/SupportExport";
import {diagnosticEvent,diagnosticError,supportPackage,type DiagnosticEvent} from "./services/supportPackage";
import {FlightPackPanel} from "./components/FlightPackPanel";
import {AtcClearanceCard} from "./components/AtcClearanceCard";
import {accountScope,flightScope} from "./services/flightWorkspace";
import { useEffect, useRef, useState } from "react";
import {
  History,
  UploadCloud,
  X,
  Archive,
  NotebookPen,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FolderSearch,
  LogOut,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Moon,
  Pin,
  PinOff,
  Plane,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Sun,
  Tablet,
  Volume2,
  VolumeX,
} from "lucide-react";
import brand from "../brand.config.json";
import {ConnectionSettings} from "./components/ConnectionSettings";
import {defaultPreferences,loadPreferences,savePreferences,loadConnection,saveConnection,verifyAndSaveConnection,normalizeApiUrl,type AirlineConnection} from "./services/preferences";
import { WorkspaceTabs, type DeckTab } from "./components/WorkspaceTabs";
import { FlightMap } from "./components/FlightMap";
import { SettingsWorkspace } from "./components/SettingsWorkspace";
import { AircraftCompatibilityPanel } from "./components/AircraftCompatibilityPanel";
import { TabletEfbView } from "./components/TabletEfbView";
import { loadCachedAiracPack, syncAiracPackIfNeeded, type AiracAirport } from "./engine/airacCache";
import { AircraftActionMonitor, normalizeAircraftSnapshot } from "./engine/aircraftProfiles";
import { CabinAudioEngine } from "./engine/cabinAudio";
import { FlightEngine, haversineNm } from "./engine/flightEngine";
import { clearFlightJournal, loadInterruptedFlight, saveFlightSnapshot } from "./engine/journal";
import { evaluatePreflightChecks } from "./engine/preflightChecks";
import { DemoApiAdapter, JgoApiAdapter, type BackendAdapter } from "./services/acarsApi";
import {
  formatArrivalGateTelex,
  formatDebriefTelex,
  formatLoadsheetTelex,
  pollHoppieInbox,
  requestHoppieDatis,
  sendCpdlcQuickReply,
  sendHoppieMessage,
  type HoppieMessage,
} from "./services/hoppieService";
import { fetchMetars, parseMetarQnhHpa, type MetarEntry } from "./services/metarService";
import { detectOnlineNetwork, type OnlineNetwork } from "./services/networkService";
import {useSoftwareUpdates,SoftwareUpdateBanner,SoftwareUpdatePreferences} from "./components/SoftwareUpdates";
import {nativeFlightStart,updateInstallBlocked} from "./services/softwareUpdates";
import type {
  ActiveDispatch,
  AircraftActionEvent,
  BootstrapResponse,
  FlightFinishResponse,
  FlightPhase,
  OooiTimes,
  PersistedFlightSession,
  RuleEvent,
  RuleManifest,
  SceneryScanResult,
  SimSnapshot,
} from "./types/acars";

type ViewState = "idle" | "active" | "finished";


const DEFAULT_SNAPSHOT: SimSnapshot = {
  connected: false,
  simulator: "msfs2024 (standby)",
  lat: 38.7813,
  lon: -9.1359,
  altitude_msl_ft: 374,
  altitude_agl_ft: 0,
  gs_kt: 0,
  ias_kt: 0,
  vs_fpm: 0,
  heading_true: 21,
  pitch_deg: 0,
  bank_deg: 0,
  g_force: 1.0,
  fuel_kg: 4200,
  on_ground: true,
  parking_brake: true,
  engines_running: false,
  landing_lights_on: false,
  sim_rate: 1.0,
  is_paused: false,
};

const DEMO_STEPS: SimSnapshot[] = [
  { ...DEFAULT_SNAPSHOT, connected: true, heading_magnetic:24, simulator: "msfs2024 (demo)", parking_brake: false, engines_running: true, gs_kt: 12, fuel_kg: 4160 },
  { ...DEFAULT_SNAPSHOT, connected: true, heading_magnetic:24, simulator: "msfs2024 (demo)", parking_brake: false, engines_running: true, landing_lights_on: true, gs_kt: 145, ias_kt: 148, pitch_deg: 11.2, altitude_msl_ft: 450, altitude_agl_ft: 80, vs_fpm: 1800, on_ground: false, lat: 38.82, lon: -9.12, fuel_kg: 4080 },
  { ...DEFAULT_SNAPSHOT, connected: true, heading_magnetic:24, simulator: "msfs2024 (demo)", parking_brake: false, engines_running: true, landing_lights_on: true, gs_kt: 265, ias_kt: 245, pitch_deg: 7.4, altitude_msl_ft: 6500, altitude_agl_ft: 6100, vs_fpm: 2200, on_ground: false, lat: 39.25, lon: -9.02, fuel_kg: 3820 },
  { ...DEFAULT_SNAPSHOT, connected: true, heading_magnetic:24, simulator: "msfs2024 (demo)", parking_brake: false, engines_running: true, landing_lights_on: false, gs_kt: 438, ias_kt: 284, pitch_deg: 2.1, altitude_msl_ft: 28000, altitude_agl_ft: 27400, vs_fpm: 0, on_ground: false, lat: 39.95, lon: -8.88, fuel_kg: 3250 },
  { ...DEFAULT_SNAPSHOT, connected: true, heading_magnetic:24, simulator: "msfs2024 (demo)", parking_brake: false, engines_running: true, landing_lights_on: false, gs_kt: 320, ias_kt: 250, pitch_deg: -2.0, altitude_msl_ft: 11000, altitude_agl_ft: 10500, vs_fpm: -1800, on_ground: false, lat: 40.75, lon: -8.76, fuel_kg: 2680 },
  { ...DEFAULT_SNAPSHOT, connected: true, heading_magnetic:24, simulator: "msfs2024 (demo)", parking_brake: false, engines_running: true, landing_lights_on: true, gs_kt: 150, ias_kt: 142, pitch_deg: 1.5, altitude_msl_ft: 1100, altitude_agl_ft: 880, vs_fpm: -720, on_ground: false, lat: 41.18, lon: -8.69, fuel_kg: 2410 },
  { ...DEFAULT_SNAPSHOT, connected: true, heading_magnetic:24, simulator: "msfs2024 (demo)", parking_brake: false, engines_running: true, landing_lights_on: true, gs_kt: 132, ias_kt: 130, pitch_deg: 4.1, altitude_msl_ft: 228, altitude_agl_ft: 0, vs_fpm: -145, g_force: 1.16, on_ground: true, lat: 41.248, lon: -8.681, fuel_kg: 2350 },
  { ...DEFAULT_SNAPSHOT, connected: true, heading_magnetic:24, simulator: "msfs2024 (demo)", parking_brake: false, engines_running: true, landing_lights_on: false, gs_kt: 14, ias_kt: 12, altitude_msl_ft: 228, altitude_agl_ft: 0, vs_fpm: 0, on_ground: true, lat: 41.249, lon: -8.681, fuel_kg: 2310 },
  { ...DEFAULT_SNAPSHOT, connected: true, heading_magnetic:24, simulator: "msfs2024 (demo)", parking_brake: true, engines_running: false, landing_lights_on: false, gs_kt: 0, ias_kt: 0, altitude_msl_ft: 228, altitude_agl_ft: 0, vs_fpm: 0, on_ground: true, lat: 41.249, lon: -8.681, fuel_kg: 2290 },
];

function fmtUtc(iso: string | null): string {
  if (!iso) return "--:--";
  const d = new Date(iso);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

function formatPhaseLabel(phase: FlightPhase): string {
  switch (phase) {
    case "boarding":
      return "Boarding";
    case "pushback":
      return "Pushback";
    case "taxi_out":
      return "Taxi";
    case "takeoff":
      return "Takeoff";
    case "climb":
      return "Climb";
    case "cruise":
      return "Cruise";
    case "descent":
      return "Descend";
    case "approach":
      return "Approach";
    case "go_around":
      return "Go Around";
    case "landing":
      return "Landing";
    case "taxi_in":
      return "Taxi";
    case "shutdown":
      return "On Blocks";
  }
}

async function openExternalUrl(url: string) {
  if ("__TAURI_INTERNALS__" in window) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("open_external_url", { url });
  } else {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export function App() {
  const [initialPreferences]=useState(()=>{try{return loadPreferences(localStorage);}catch{return {...defaultPreferences};}});
  const [initialConnection]=useState(()=>{try{return loadConnection(localStorage,brand.defaultApiBaseUrl,initialPreferences.rememberKey);}catch{return {apiBaseUrl:brand.defaultApiBaseUrl,apiKey:"",rememberKey:initialPreferences.rememberKey};}});
  const [preferencesError,setPreferencesError]=useState<string|null>(null);
  const [theme,setTheme]=useState(initialPreferences.theme);
  const [apiBaseUrl,setApiBaseUrl]=useState(initialConnection.apiBaseUrl);
  const [apiKey,setApiKey]=useState(initialConnection.apiKey);
  const [rememberKey,setRememberKey]=useState(initialPreferences.rememberKey);
  const [adapter, setAdapter] = useState<BackendAdapter | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [rules, setRules] = useState<RuleManifest | null>(null);
  const [dispatch, setDispatch] = useState<ActiveDispatch | null>(null);
  const [siteDispatchUrl, setSiteDispatchUrl] = useState(brand.defaultSiteUrl);
  const [interrupted, setInterrupted] = useState<PersistedFlightSession | null>(null);
  const [recoverySession,setRecoverySession]=useState<PersistedFlightSession|null>(null);
  const [completedSession,setCompletedSession]=useState<PersistedFlightSession|null>(null);
  const [showRecovery,setShowRecovery]=useState(false);
  const [receipts,setReceipts]=useState<SubmissionReceipt[]>([]);
  const submissionBusyRef=useRef(false);

  const [sim, setSim] = useState<SimSnapshot>(DEFAULT_SNAPSHOT);
  const [view, setView] = useState<ViewState>("idle");
  const [deckTab, setDeckTab] = useState<DeckTab>("flight");
  const [phase, setPhase] = useState<FlightPhase>("boarding");
  const [oooi, setOooi] = useState<OooiTimes>({ out_utc: null, off_utc: null, on_utc: null, in_utc: null });
  const [liveScore, setLiveScore] = useState(0);
  const [ruleEvents, setRuleEvents] = useState<RuleEvent[]>([]);
  const [actionEvents, setActionEvents] = useState<AircraftActionEvent[]>([]);
  const [activeProfileName, setActiveProfileName] = useState("msfs default");
  const [depSamples, setDepSamples] = useState(0);
  const [appSamples, setAppSamples] = useState(0);

  const [activePirepId, setActivePirepId] = useState<string | null>(null);
  const [submissionState, setSubmissionState] = useState<"idle" | "submitting" | "failed">("idle");
  const [finishResult, setFinishResult] = useState<FlightFinishResponse | null>(null);
  const [showReplay,setShowReplay]=useState(false);
  const [revision,setRevision]=useState<{base:ActiveDispatch;incoming:ActiveDispatch}|null>(null);
  const [showRevision,setShowRevision]=useState(false);
  const dismissedRevisionRef=useRef<string|null>(null);
  useEffect(()=>{setRevision(null);setShowRevision(false);setShowReplay(false);dismissedRevisionRef.current=null;},[bootstrap?.pilot.id,apiBaseUrl,isDemoMode]);
  const authIdentityRef=useRef("");authIdentityRef.current=JSON.stringify([apiBaseUrl,bootstrap?.pilot.id,isDemoMode]);
  const dispatchRef=useRef(dispatch);dispatchRef.current=dispatch;
  const viewRef=useRef(view);viewRef.current=view;
  const [briefingNotice,setBriefingNotice]=useState('');
  const [lastLandingSummary, setLastLandingSummary] = useState<string | null>(null);
  const [onlineNetwork, setOnlineNetwork] = useState<OnlineNetwork>(null);
  const [detectedStand, setDetectedStand] = useState<string | null>(null);

  const [pilotComment, setPilotComment] = useState("");
  const [autoStart, setAutoStart] = useState(initialPreferences.autoStart);
  const [autoFile, setAutoFile] = useState(initialPreferences.autoFile);
  const [showPreflight, setShowPreflight] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showPacks,setShowPacks]=useState(false);
  const [showApproach,setShowApproach]=useState(false);
  const [showClearance,setShowClearance]=useState(false);
  const [showMap, setShowMap] = useState(initialPreferences.showMap);
  const [miniMode, setMiniMode] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(initialPreferences.alwaysOnTop);
  const [audioEnabled, setAudioEnabled] = useState(initialPreferences.audioEnabled);
  const [simProvider, setSimProvider] = useState<"msfs" | "xplane">(initialPreferences.simProvider);
  const [discordRpcEnabled, setDiscordRpcEnabled] = useState(initialPreferences.discordRpcEnabled);

  const [metars, setMetars] = useState<MetarEntry[]>([]);
  const [hoppieLogon, setHoppieLogon] = useState(() => {
    try {
      return localStorage.getItem("jgo_acars_hoppie_logon") || "";
    } catch {
      return "";
    }
  });
  const [hoppieTo, setHoppieTo] = useState("SERVER");
  const [hoppieText, setHoppieText] = useState("");
  const [hoppieMessages, setHoppieMessages] = useState<HoppieMessage[]>([]);
  const [hoppieStatus, setHoppieStatus] = useState<string | null>(null);

  const [airacAirports, setAiracAirports] = useState<AiracAirport[]>(
    () => loadCachedAiracPack()?.airports ?? [],
  );
  const [trackCoords, setTrackCoords] = useState<Array<[number, number]>>([]);
  const [sceneryFolder, setSceneryFolder] = useState(initialPreferences.sceneryFolder);
  const [sceneryStatus, setSceneryStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const softwareUpdater=useSoftwareUpdates();
  const [confirmClose, setConfirmClose] = useState(false);
  const [tabletMode, setTabletMode] = useState(initialPreferences.tabletMode);
  const [tabletInfo, setTabletInfo] = useState<{
    running: boolean;
    port: number;
    lan_url: string;
    local_url: string;
  } | null>(null);
  const [tabletCopied, setTabletCopied] = useState(false);
  const tabletStateRef = useRef<string>("{}");

  const [siteContact,setSiteContact]=useState<SiteContact>({success:null,failed:false});
  const [lastSimSample,setLastSimSample]=useState<number|null>(null);
  useEffect(()=>{if(sim.connected)setLastSimSample(Date.now());},[sim]);
  useEffect(()=>{if(miniMode){setShowReplay(false);setShowRevision(false);}},[miniMode]);
  const diagnosticEventsRef=useRef<DiagnosticEvent[]>([]);
  useEffect(()=>{
    const add=(kind:string,value:string)=>{const previous=[...diagnosticEventsRef.current].reverse().find(e=>e.kind===kind);if(previous?.value===value)return;const event=diagnosticEvent(kind,value);if(event)diagnosticEventsRef.current=[...diagnosticEventsRef.current,event].slice(-100);};
    if(view==='active')add('phase',phase);
    add('simulator',sim.connected?'connected':'disconnected');
    add('submission',submissionState);
    if(error)add('error',diagnosticError(error));
  },[phase,view,sim.connected,submissionState,error]);

  const engineRef = useRef<FlightEngine | null>(null);
  const pendingFinishRef=useRef<Record<string,unknown>|null>(null);
  const lastCheckpointMsRef=useRef(0);
  const actionMonitorRef = useRef<AircraftActionMonitor | null>(null);
  const audioRef = useRef<CabinAudioEngine>(new CabinAudioEngine());
  const demoStepRef = useRef(0);
  const lastPingMsRef = useRef(0);
  const arrivalGateSentRef = useRef(false);
  const debriefTelexSentRef = useRef(false);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(()=>{
    try{savePreferences(localStorage,{theme,autoStart,autoFile,audioEnabled,simProvider,discordRpcEnabled,sceneryFolder,showMap,tabletMode,alwaysOnTop,rememberKey});if(!rememberKey)saveConnection(localStorage,loadConnection(localStorage,brand.defaultApiBaseUrl,false));localStorage.setItem("jgo_acars_hoppie_logon",hoppieLogon);setPreferencesError(null);}
    catch{setPreferencesError("Preferences could not be saved on this PC. Check available storage before closing ACARS.");}
  },[theme,autoStart,autoFile,audioEnabled,simProvider,discordRpcEnabled,sceneryFolder,showMap,tabletMode,alwaysOnTop,rememberKey,hoppieLogon]);
  useEffect(()=>{audioRef.current.enabled=audioEnabled;},[audioEnabled]);
  useEffect(()=>{
    if("__TAURI_INTERNALS__" in window){void import("@tauri-apps/api/core").then(async({invoke})=>{
      await invoke("set_always_on_top",{enabled:initialPreferences.alwaysOnTop});
      await invoke("set_window_mode",{mode:initialPreferences.tabletMode?"tablet":"compact"});
    }).catch(()=>setError("Could not restore the saved window preferences."));}
    if(initialConnection.apiKey)void connect(new JgoApiAdapter(initialConnection.apiBaseUrl,initialConnection.apiKey),false,initialConnection);
  },[]);

  async function connect(nextAdapter:BackendAdapter,demo=false,connection:AirlineConnection={apiBaseUrl,apiKey,rememberKey}):Promise<boolean>{
    setBusy(true);setError(null);
    try{
      const verify=async()=>{
        const boot=await nextAdapter.bootstrap();
        const [ruleManifest,disp,saved]=await Promise.all([nextAdapter.getRules(),nextAdapter.getActiveDispatch(),loadInterruptedFlight()]);
        setSiteContact({success:Date.now(),failed:false});
        if(demo&&saved&&!saved.demo)throw new Error("Recover the saved flight before starting a demo.");
        if(!demo&&saved?.demo)throw new Error("Resume and finish the saved demo before connecting to the airline.");
        if(saved&&!demo){const mismatch=recoveryIdentity(saved,connection.apiBaseUrl,boot.pilot.id);if(mismatch)throw new Error(mismatch);}
        if(!demo&&saved?.api_base_url&&normalizeApiUrl(saved.api_base_url)!==normalizeApiUrl(connection.apiBaseUrl))throw new Error("Recover the saved flight using its original airline connection first.");
        return {boot,ruleManifest,disp,saved};
      };
      const {boot,ruleManifest,disp,saved}=demo?await verify():await verifyAndSaveConnection(localStorage,connection,verify);
      if(!demo){setApiBaseUrl(connection.apiBaseUrl);setApiKey(connection.apiKey);setRememberKey(connection.rememberKey);}
      setAdapter(nextAdapter);setIsDemoMode(demo);setBootstrap(boot);setRules(ruleManifest);setDispatch(disp.dispatch);setInterrupted(saved);setRecoverySession(saved);setShowRecovery(Boolean(saved));
      setSiteDispatchUrl(disp.site_dispatch_url||(!demo?connection.apiBaseUrl.replace(/\/api(\/v1\/acars)?\/?$/i,""):brand.defaultSiteUrl));
      if(!demo&&boot.airac.pack_url){void syncAiracPackIfNeeded(boot.airac.cycle,boot.airac.pack_url,connection.apiKey.trim()).then(pack=>{if(pack)setAiracAirports(pack.airports);});}
      return true;
    }catch(err){setError(err instanceof Error?err.message:"Failed to connect to the airline API.");return false;}
    finally{setBusy(false);}
  }
  async function changeConnection(connection:AirlineConnection):Promise<boolean>{
    if(busy||engineRef.current||interrupted||submissionState!=="idle"||pendingFinishRef.current)return false;
    const normalized={...connection,apiBaseUrl:normalizeApiUrl(connection.apiBaseUrl),apiKey:connection.apiKey.trim()};
    return connect(new JgoApiAdapter(normalized.apiBaseUrl,normalized.apiKey),false,normalized);
  }

  function flightCheckpoint(engine=engineRef.current,selectedDispatch=dispatch,pirepId=activePirepId): PersistedFlightSession|null {
    if(!engine||!selectedDispatch||!pirepId)return null;
    return {pirep_id:pirepId,dispatch:selectedDispatch,phase:engine.phase,oooi:engine.oooi,
      started_at:engine.oooi.out_utc??new Date().toISOString(),initial_fuel_kg:engine.initialFuelKg??sim.fuel_kg,
      distance_flown_nm:engine.distanceFlownNm,rule_events:engine.ruleEvents,departure_metrics:engine.departureMetrics,landing_metrics:engine.landingMetrics,
      recording:engine.checkpointRecording(),monitor:actionMonitorRef.current?.checkpoint(),api_base_url:apiBaseUrl,
      pilot_id:bootstrap?.pilot.id,demo:isDemoMode,saved_at:new Date().toISOString(),submission:recoverySession?.pirep_id===activePirepId?recoverySession.submission:undefined,
      ...(pendingFinishRef.current?{pending_finish_payload:pendingFinishRef.current}:{})};
  }

  const applySnapshotRef = useRef<(nextSnap: SimSnapshot) => void>(() => {});

  function applySnapshot(nextSnap: SimSnapshot) {
    const engine = engineRef.current;
    if (!engine || !adapter || !activePirepId || !dispatch) return;

    if(viewRef.current!=="active")return;
    if(!nextSnap.connected||pendingFinishRef.current){setSim(nextSnap);return;}
    nextSnap=normalizeAircraftSnapshot(nextSnap);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const prevMilestoneCount = engine.milestones.length;
    const { phaseChanged } = engine.tick(nextSnap, nowMs);
    const newMilestones = engine.milestones.slice(prevMilestoneCount);

    try {
      if (actionMonitorRef.current) {
        const newActs = actionMonitorRef.current.update(nextSnap, nowIso);
        if (actionMonitorRef.current.profile.meta.name !== activeProfileName) {
          setActiveProfileName(actionMonitorRef.current.profile.meta.name);
        }
        if (phaseChanged) {
          actionMonitorRef.current.events.push({
            feature: "Phase",
            label: "Phase",
            value: `${formatPhaseLabel(engine.phase)} (${Math.round(nextSnap.altitude_msl_ft).toLocaleString()} ft · ${Math.round(nextSnap.gs_kt)} kt · Fuel ${Math.round(nextSnap.fuel_kg)} kg)`,
            timestamp_utc: nowIso,
          });
        }
        if (newMilestones.length > 0) {
          actionMonitorRef.current.events.push(...newMilestones);
        }
        if (newActs.length > 0 || phaseChanged || newMilestones.length > 0) {
          setActionEvents([...actionMonitorRef.current.events]);
        }
      }
    } catch (err) {
      console.warn("[OpenSim ACARS] ActionMonitor error:", err);
    }

    if (phaseChanged) {
      try {
        audioRef.current.enabled = audioEnabled;
        audioRef.current.onPhaseChange(engine.phase);
      } catch {
        // ignore audio errors
      }

      if (engine.phase === "descent" && hoppieLogon.trim() && !arrivalGateSentRef.current) {
        arrivalGateSentRef.current = true;
        const arrLat = dispatch.arrival.lat;
        const arrLon = dispatch.arrival.lon;
        const standPromise =
          arrLat != null && arrLon != null
            ? adapter.getNearestStand(dispatch.arrival.icao, arrLat, arrLon).catch(() => null)
            : Promise.resolve(null);
        void Promise.all([
          standPromise,
          fetchMetars([dispatch.arrival.icao]).catch(() => []),
        ]).then(([st, mList]) => {
          const standLabel = st?.name ?? "GATE ASSIGNED BY ATC";
          const qnh = mList[0] ? parseMetarQnhHpa(mList[0].raw) : null;
          const pkt = formatArrivalGateTelex(dispatch, standLabel, qnh);
          void sendHoppieMessage(hoppieLogon, "JGOOPS", dispatch.callsign, "telex", pkt);
        });
      }

      if (engine.phase === "shutdown" && !engine.landingMetrics.stand) {
        void adapter.getNearestStand(dispatch.arrival.icao, nextSnap.lat, nextSnap.lon).then((st) => {
          if (st) {
            setDetectedStand(`${st.icao} · ${st.name}`);
            engine.landingMetrics.stand = st.name;
          }
        });
      }
      if (engine.phase === "shutdown" && hoppieLogon.trim() && !debriefTelexSentRef.current) {
        debriefTelexSentRef.current = true;
        const pkt = formatDebriefTelex(
          dispatch,
          engine.oooi,
          engine.landingMetrics.touchdown_vs_fpm,
          engine.landingMetrics.touchdown_g_force,
          engine.getLiveScore(),
        );
        void sendHoppieMessage(hoppieLogon, "JGOOPS", dispatch.callsign, "telex", pkt);
      }
      if (engine.phase === "shutdown" && autoFile) {
        void handleFinishFlight();
      }
    }

    setSim(nextSnap);
    setTrackCoords((prev) => [...prev.slice(-240), [nextSnap.lon, nextSnap.lat]]);
    setPhase(engine.phase);
    setOooi({ ...engine.oooi });
    setLiveScore(engine.getLiveScore());
    setRuleEvents([...engine.ruleEvents]);
    setDepSamples(engine.departureTrace.samples.length);
    setAppSamples(engine.approachTrace.samples.length);
    if(phaseChanged||nowMs-lastCheckpointMsRef.current>=5000) {
      lastCheckpointMsRef.current=nowMs;
      const checkpoint=flightCheckpoint();
      if(checkpoint)void saveFlightSnapshot(checkpoint).then(()=>setRecoverySession(checkpoint)).catch(err=>setError("Recording could not be saved locally: "+String(err)));
    }

    const intervalMs = (bootstrap?.features.position_interval_sec ?? 15) * 1000;
    if (phaseChanged || nowMs - lastPingMsRef.current >= intervalMs) {
      lastPingMsRef.current = nowMs;
      const distRem =
        dispatch.arrival.lat !== null && dispatch.arrival.lon !== null
          ? Math.round(haversineNm(nextSnap.lat, nextSnap.lon, dispatch.arrival.lat, dispatch.arrival.lon) * 10) / 10
          : null;

      void adapter.sendPosition(activePirepId, {
        timestamp: new Date(nowMs).toISOString(),
        phase: engine.phase,
        lat: nextSnap.lat,
        lon: nextSnap.lon,
        altitude_msl_ft: nextSnap.altitude_msl_ft,
        altitude_agl_ft: nextSnap.altitude_agl_ft,
        gs_kt: nextSnap.gs_kt,
        ias_kt: nextSnap.ias_kt,
        vs_fpm: nextSnap.vs_fpm,
        heading_true: nextSnap.heading_true,
        fuel_kg: nextSnap.fuel_kg,
        distance_flown_nm: Math.round(engine.distanceFlownNm * 10) / 10,
        distance_remaining_nm: distRem,
        com1_mhz: nextSnap.com1_mhz,
        squawk: nextSnap.squawk,
        transponder_mode: nextSnap.transponder_mode,
        sim_rate: nextSnap.sim_rate,
        is_paused: nextSnap.is_paused,
      });



      if (discordRpcEnabled && "__TAURI_INTERNALS__" in window) {
        void import("@tauri-apps/api/core").then(({ invoke }) =>
          invoke("discord_update_presence", {
            callsign: dispatch.callsign,
            departure: dispatch.departure.icao,
            arrival: dispatch.arrival.icao,
            aircraft: dispatch.aircraft?.icao ?? "ACFT",
            phase: engine.phase.replace("_", " "),
            altitudeFt: Math.round(nextSnap.altitude_msl_ft),
          }),
        );
      }
    }
  }

  applySnapshotRef.current = applySnapshot;

  // Live Tauri simulator polling loop
  useEffect(() => {
    if (!bootstrap || isDemoMode) return;
    const isTauri = "__TAURI_INTERNALS__" in window;
    if (!isTauri) return;

    const poll = async () => {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const snap = await invoke<SimSnapshot>("get_sim_snapshot", { provider: simProvider });
        if (view === "active") {
          applySnapshotRef.current(snap);
        } else {
          setSim(snap);
          if (
            autoStart && !busy &&
            view === "idle" &&
            dispatch &&
            snap.connected &&
            (snap.pushback_active || snap.engines_running)
          ) {
            void handleStartFlight();
          }
        }
      } catch {
        // ignore transient poll errors
      }
    };

    void poll();
    const id = window.setInterval(poll, view === "active" ? 250 : 1000);
    return () => window.clearInterval(id);
  }, [bootstrap, view, isDemoMode, activePirepId, simProvider, autoStart, busy]);

  // Check late documents and revisions while visible; active plans never get replaced.
  useEffect(() => {
    if(!bootstrap || !adapter || isDemoMode || view==='finished')return;
    let stopped=false,inFlight=false;
    const poll=async()=>{if(document.hidden||busy||inFlight)return;inFlight=true;try{const result=await adapter.getActiveDispatch();if(!stopped){setSiteContact({success:Date.now(),failed:false});receiveDispatch(result.dispatch);}}catch{if(!stopped)setSiteContact(current=>({...current,failed:true}));/* Keep the last flight/document through temporary network failures. */}finally{inFlight=false;}};
    const id=window.setInterval(()=>void poll(),needsBriefingRefresh(dispatch)?30000:60000);
    return()=>{stopped=true;window.clearInterval(id);};
  },[bootstrap,adapter,isDemoMode,view,dispatch,busy]);

  // Auto-detect departure stand when connected on ground
  useEffect(() => {
    if (!adapter || !dispatch || view !== "idle" || !sim.connected || !sim.on_ground || detectedStand) {
      return;
    }
    void adapter.getNearestStand(dispatch.departure.icao, sim.lat, sim.lon).then((st) => {
      if (st) setDetectedStand(`${st.icao} · ${st.name}`);
    });
  }, [adapter, dispatch, view, sim.connected, sim.on_ground, sim.lat, sim.lon, detectedStand]);

  // VATSIM online check during active flight
  useEffect(() => {
    if (view !== "active" || !dispatch || isDemoMode) {
      setOnlineNetwork(null);
      return;
    }
    const check = () => void detectOnlineNetwork(dispatch.callsign).then(setOnlineNetwork);
    check();
    const id = window.setInterval(check, 120000);
    return () => window.clearInterval(id);
  }, [view, dispatch, isDemoMode]);

  // Auto-poll Hoppie inbox every 45s during active flight when logon is configured
  useEffect(() => {
    if (view !== "active" || !dispatch || !hoppieLogon.trim() || isDemoMode) return;
    const pollInbox = async () => {
      try {
        const msgs = await pollHoppieInbox(hoppieLogon, dispatch.callsign);
        if (msgs.length > 0) {
          setHoppieMessages((prev) => [...msgs, ...prev]);
        }
      } catch {
        // ignore transient Hoppie error
      }
    };
    const id = window.setInterval(() => void pollInbox(), 45000);
    return () => window.clearInterval(id);
  }, [view, dispatch, hoppieLogon, isDemoMode]);

  // Keep Tablet EFB live state synced over LAN when server is running
  tabletStateRef.current = JSON.stringify({
    view,
    phase,
    sim,
    dispatch,
    oooi,
    liveScore,
    activePirepId,
    activeProfileName,
    detectedStand,
    ruleEvents,
    actionEvents,
    metars,
    hoppieMessages,
    trackCoords,
    departureMetrics: engineRef.current?.departureMetrics ?? null,
    landingMetrics: engineRef.current?.landingMetrics ?? null,
    airacCycle: bootstrap?.airac.cycle ?? null,
    cartoKey: bootstrap?.basemap.carto_key ?? null,
  });

  useEffect(() => {
    if (!tabletInfo?.running || !("__TAURI_INTERNALS__" in window)) return;
    const push = async () => {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        await invoke("tablet_push_state", { stateJson: tabletStateRef.current });
      } catch {
        // ignore transient push error
      }
    };
    void push();
    const id = window.setInterval(push, 500);
    return () => window.clearInterval(id);
  }, [tabletInfo?.running]);

  // Warn before closing window while a flight is active (Tauri CloseRequested + browser beforeunload)
  useEffect(() => {
    const active = view === "active";
    if (!active) {
      setConfirmClose(false);
    }

    if ("__TAURI_INTERNALS__" in window) {
      void import("@tauri-apps/api/core").then(({ invoke }) =>
        invoke("set_flight_active", { active }),
      );
      let unlisten: (() => void) | null = null;
      void import("@tauri-apps/api/event").then(({ listen }) =>
        listen("close-requested-during-flight", () => {
          setConfirmClose(true);
        }).then((fn) => {
          unlisten = fn;
        }),
      );
      return () => {
        if (unlisten) unlisten();
      };
    }

    if (!active) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [view]);

  function resetToDispatch() {
    setCompletedSession(null);setShowRecovery(false);setShowReplay(false);setRevision(null);setShowRevision(false);dismissedRevisionRef.current=null;
    engineRef.current = null;
    setView("idle");
    setDeckTab("flight");
    setActivePirepId(null);
    setFinishResult(null);
    setDetectedStand(null);
    setTrackCoords([]);
    void refreshDispatch();
  }

  function receiveDispatch(incoming:ActiveDispatch|null){
    const current=dispatchRef.current;
    if(current&&incoming&&briefingChanges(current,incoming).length){
      const signature=JSON.stringify([incoming.flight_id,incoming.bid_id,incoming.aircraft?.id,briefingSignature(incoming)]);
      if(dismissedRevisionRef.current!==signature)setRevision({base:current,incoming});
      return;
    }
    if(!current||!incoming||!sameDispatch(current,incoming)){setRevision(null);setShowRevision(false);}
    setDispatch(value=>refreshFlightDispatch(value,incoming,viewRef.current==='active'));
  }
  function keepSelectedBriefing(){
    if(revision)dismissedRevisionRef.current=JSON.stringify([revision.incoming.flight_id,revision.incoming.bid_id,revision.incoming.aircraft?.id,briefingSignature(revision.incoming)]);
    setRevision(null);setShowRevision(false);
  }
  function acceptBriefingRevision(){
    if(!bootstrap||busy||!revision||!canAcceptRevision(dispatchRef.current,revision.base,revision.incoming,viewRef.current==='active'))return;
    setDispatch(revision.incoming);setRevision(null);setShowRevision(false);setBriefingNotice('Revised briefing accepted.');
  }

  async function refreshDispatch() {
    if (!adapter) return;
    const identity=authIdentityRef.current;
    setBusy(true);
    setError(null);
    setDetectedStand(null);
    try {
      const disp = await adapter.getActiveDispatch();
      if(identity!==authIdentityRef.current)return;
      setSiteContact({success:Date.now(),failed:false});
      receiveDispatch(disp.dispatch);
      if(view==='active')setBriefingNotice('Checked the saved briefing. Tracking is unchanged; only missing data for the same flight, bid and aircraft can be filled.');
    } catch (err) {
      if(identity!==authIdentityRef.current)return;
      setSiteContact(current=>({...current,failed:true}));
      setError(err instanceof Error ? err.message : "Could not refresh dispatch.");
    } finally {
      setBusy(false);
    }
  }

  async function handleStartFlight() {
    if (busy || !adapter || !dispatch || !bootstrap || !rules) return;
    if(interrupted||pendingFinishRef.current){setShowRecovery(true);return;}
    setBusy(true);
    setError(null);
    let flightStarted=false,reserved=false;
    try {
      await nativeFlightStart("reserve_flight_start");reserved=true;
      if(await loadInterruptedFlight())throw new Error("A saved flight needs recovery before starting another flight.");
      const started = await adapter.startFlight(dispatch, bootstrap.rules.version);
      flightStarted=true;
      const arrivalCoords =
        dispatch.arrival.lat !== null && dispatch.arrival.lon !== null
          ? { lat: dispatch.arrival.lat, lon: dispatch.arrival.lon }
          : null;
      const engine = new FlightEngine(
        dispatch.simbrief.cruise_fl,
        rules,
        dispatch.arrival.runways ?? [],
        arrivalCoords,
        null,
      );
      void fetchMetars([dispatch.departure.icao]).then((list) => {
        if (list[0]) {
          engine.metarQnhHpa = parseMetarQnhHpa(list[0].raw);
        }
      });
      if (sim.on_ground) {
        void adapter.getNearestStand(dispatch.departure.icao, sim.lat, sim.lon).then((st) => {
          if (st) {
            setDetectedStand(`${st.icao} · ${st.name}`);
            engine.departureMetrics.stand = st.name;
          }
        });
      }
      const monitor = new AircraftActionMonitor(
        sim.aircraft_title || dispatch.aircraft?.name || dispatch.aircraft?.icao || "",
      );
      engine.recordingQuality.client_version=brand.appVersion;
      engineRef.current = engine;
      pendingFinishRef.current=null;lastCheckpointMsRef.current=0;
      actionMonitorRef.current = monitor;
      setActiveProfileName(monitor.profile.meta.name);
      setActionEvents([]);
      demoStepRef.current = 0;
      lastPingMsRef.current = 0;
      arrivalGateSentRef.current = false;
      debriefTelexSentRef.current = false;
      if (hoppieLogon.trim()) {
        const loadsheetPkt = formatLoadsheetTelex(dispatch);
        void sendHoppieMessage(hoppieLogon, "JGOOPS", dispatch.callsign, "telex", loadsheetPkt);
      }

      setActivePirepId(started.pirep_id);
      setPhase("boarding");
      setOooi({ out_utc: null, off_utc: null, on_utc: null, in_utc: null });
      setLiveScore(0);
      setRuleEvents([]);
      setDepSamples(0);
      setAppSamples(0);
      setFinishResult(null);
      setSubmissionState("idle");
      setInterrupted(null);
      setDeckTab("flight");
      setView("active");
      setCompletedSession(null);
      const firstCheckpoint=flightCheckpoint(engine,dispatch,started.pirep_id);
      if(firstCheckpoint){await saveFlightSnapshot(firstCheckpoint);setRecoverySession(firstCheckpoint);}
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start flight.");
    } finally {
      if(reserved)await nativeFlightStart("finish_flight_start",flightStarted).catch(()=>{});
      setBusy(false);
    }
  }

  async function handleResumeInterrupted() {
    if (!interrupted || !rules || busy) return;
    const mismatch=bootstrap?recoveryIdentity(interrupted,apiBaseUrl,bootstrap.pilot.id):"Sign in to recover this flight.";
    if(mismatch){setError(mismatch);return;}
    if(interrupted.pending_finish_payload){await retryRecoveryUpload();return;}
    setBusy(true);
    let reserved=false;
    try {
      await nativeFlightStart("reserve_flight_start");reserved=true;
    const arrival=interrupted.dispatch.arrival;
    const engine = new FlightEngine(interrupted.dispatch.simbrief.cruise_fl, rules,arrival.runways??[],arrival.lat!=null&&arrival.lon!=null?{lat:arrival.lat,lon:arrival.lon}:null);
    engine.restore({
      phase: interrupted.phase,
      oooi: interrupted.oooi,
      initialFuelKg: interrupted.initial_fuel_kg,
      distanceFlownNm: interrupted.distance_flown_nm,
      ruleEvents: interrupted.rule_events,
      departureMetrics: interrupted.departure_metrics,
      landingMetrics: interrupted.landing_metrics,
      recording: interrupted.recording,
    });
    engine.recordingQuality.client_version=brand.appVersion;
    engineRef.current = engine;
    const monitor=new AircraftActionMonitor(sim.aircraft_title||interrupted.dispatch.aircraft?.name||"");
    if(interrupted.monitor)monitor.restore(interrupted.monitor);
    actionMonitorRef.current=monitor;setActionEvents([...monitor.events]);
    pendingFinishRef.current=interrupted.pending_finish_payload??null;
    setDepSamples(engine.departureTrace.samples.length);setAppSamples(engine.approachTrace.samples.length);
    setDispatch(interrupted.dispatch);
    setActivePirepId(interrupted.pirep_id);
    setPhase(engine.phase);
    setOooi({ ...engine.oooi });
    setLiveScore(engine.getLiveScore());
    setRuleEvents([...engine.ruleEvents]);
    setInterrupted(null);
    setView("active");setShowRecovery(false);
    } catch(error) {setError(error instanceof Error?error.message:String(error));}
    finally {if(reserved)await nativeFlightStart("finish_flight_start",Boolean(engineRef.current)).catch(()=>{});setBusy(false);}
  }

  function handleStepDemoFlight() {
    const idx = demoStepRef.current;
    if (idx >= DEMO_STEPS.length) return;
    demoStepRef.current = idx + 1;
    applySnapshot(DEMO_STEPS[idx]);

  }

  async function handleFinishFlight() {
    if (busy || submissionBusyRef.current || !adapter || !activePirepId || !engineRef.current) return;
    submissionBusyRef.current=true;
    setBusy(true);
    setSubmissionState("submitting");
    setError(null);
    try {
      const lm = engineRef.current.landingMetrics;
      const parts: string[] = [];
      if (lm.runway) parts.push(`RWY ${lm.runway}`);
      if (lm.touchdown_vs_fpm !== null) parts.push(`${Math.round(lm.touchdown_vs_fpm)} fpm`);
      if (lm.touchdown_g_force !== null) parts.push(`${lm.touchdown_g_force.toFixed(2)} G`);
      if (typeof lm.distance_from_threshold_m === "number") {
        parts.push(`${lm.distance_from_threshold_m} m from threshold`);
      }
      setLastLandingSummary(parts.length > 0 ? parts.join(" · ") : null);

      const payload = pendingFinishRef.current??{
        ...engineRef.current.buildFinishPayload(pilotComment.trim()),
        action_events: actionMonitorRef.current?.events ?? actionEvents,
        network: onlineNetwork,
      };
      pendingFinishRef.current=payload;
      const checkpoint=flightCheckpoint();if(!checkpoint)throw new Error("Recording checkpoint unavailable.");
      await saveFlightSnapshot(checkpoint);
      await completeSavedSubmission(checkpoint);
    } catch (err) {
      setSubmissionState("failed");
      setError(err instanceof Error ? err.message : "Could not file PIREP.");
    } finally {
      submissionBusyRef.current=false;setBusy(false);
    }
  }

  async function completeSavedSubmission(session:PersistedFlightSession){
    if(!adapter||!bootstrap)throw new Error("Connect to the airline first.");
    const mismatch=recoveryIdentity(session,apiBaseUrl,bootstrap.pilot.id);if(mismatch)throw new Error(mismatch);
    const {result,receipts:nextReceipts}=await submitSavedRecording({session,account:accountScope(apiBaseUrl,bootstrap.pilot.id,isDemoMode),storage:localStorage,
      save:async saved=>{await saveFlightSnapshot(saved);setRecoverySession(saved);if(interrupted)setInterrupted(saved);},
      send:(id,payload)=>adapter.finishFlight(id,payload),clear:clearFlightJournal}).finally(()=>{
        try{setReceipts(submissionReceipts(localStorage,accountScope(apiBaseUrl,bootstrap.pilot.id,isDemoMode)));}catch{/* Keep the saved recording and original submission error. */}
      });
    pendingFinishRef.current=null;setRecoverySession(null);setInterrupted(null);setCompletedSession(session);setReceipts(nextReceipts);
    setDispatch(session.dispatch);setRuleEvents(session.rule_events);setActionEvents(session.monitor?.events??[]);
    setPilotComment("");setFinishResult(result);setSubmissionState("idle");setView("finished");setShowRecovery(false);
  }
  async function retryRecoveryUpload(){
    const session=interrupted??recoverySession;if(!session||busy||submissionBusyRef.current)return;
    submissionBusyRef.current=true;setBusy(true);setSubmissionState("submitting");setError(null);
    try{await completeSavedSubmission(session);}catch(err){setSubmissionState("failed");setError(err instanceof Error?err.message:"Upload retry failed. The saved recording is retained.");}
    finally{submissionBusyRef.current=false;setBusy(false);}
  }

  async function handleCancelFlight() {
    if (!adapter || !activePirepId) return;
    setBusy(true);
    setError(null);
    try {
      await adapter.cancelFlight(activePirepId);
      pendingFinishRef.current=null;
      await clearFlightJournal();
      setRecoverySession(null);setInterrupted(null);
      engineRef.current = null;
      setActivePirepId(null);
      setView("idle");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel flight.");
    } finally {
      setBusy(false);
    }
  }

  async function handleScanScenery() {
    if (!adapter || !sceneryFolder.trim()) return;
    setBusy(true);
    setSceneryStatus(null);
    setError(null);
    try {
      let scan: SceneryScanResult;
      if ("__TAURI_INTERNALS__" in window) {
        const { invoke } = await import("@tauri-apps/api/core");
        scan = await invoke<SceneryScanResult>("scan_installed_airports", {
          simulator: "msfs2024",
          folders: [sceneryFolder.trim()],
        });
      } else {
        scan = {
          simulator: "msfs2024",
          scan_hash: "sha256:browser-preview",
          scanned_at: new Date().toISOString(),
          airports: [
            { icao: "LPPT", tier: "addon" },
            { icao: "LPPR", tier: "addon" },
          ],
        };
      }
      const res = await adapter.syncScenery(scan);
      setSceneryStatus(`Synced ${res.airport_count} installed airports to JGO.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scenery scan failed.");
    } finally {
      setBusy(false);
    }
  }

  async function loadMetarsForDispatch() {
    if (!dispatch) return;
    const icaos = [
      dispatch.departure.icao,
      dispatch.arrival.icao,
      ...(dispatch.alternate_icao ? [dispatch.alternate_icao] : []),
    ];
    const sbWx = dispatch.simbrief.weather;
    setMetars(
      await fetchMetars(icaos, {
        orig: { icao: dispatch.departure.icao, metar: sbWx?.orig_metar, taf: sbWx?.orig_taf },
        dest: { icao: dispatch.arrival.icao, metar: sbWx?.dest_metar, taf: sbWx?.dest_taf },
        altn: dispatch.alternate_icao
          ? { icao: dispatch.alternate_icao, metar: sbWx?.altn_metar, taf: sbWx?.altn_taf }
          : undefined,
      }),
    );
  }

  const coachingInput={departure:engineRef.current?.departureMetrics??null,landing:engineRef.current?.landingMetrics??null,rules:ruleEvents,approachSamples:appSamples};
  function getSupportReport(){return supportPackage({version:brand.appVersion,provider:simProvider,sim,profileId:actionMonitorRef.current?.profile.meta.id??sim.aircraft_profile_id??'unknown',authenticated:!!bootstrap,connectionConfigured:!!apiBaseUrl,phase,pendingSubmission:!!pendingFinishRef.current,interrupted:!!interrupted,departureSamples:depSamples,approachSamples:appSamples,events:diagnosticEventsRef.current,rules:ruleEvents,error,demo:isDemoMode});}
  const workspaceAccount=accountScope(apiBaseUrl,bootstrap?.pilot.id,isDemoMode);
  const workspaceFlight=flightScope(workspaceAccount,dispatch);
  useEffect(()=>{setReceipts([]);if(bootstrap)try{setReceipts(submissionReceipts(localStorage,workspaceAccount));}catch(err){setError(err instanceof Error?err.message:"Saved receipts could not be loaded.");}},[workspaceAccount,Boolean(bootstrap)]);
  const preflight = dispatch ? evaluatePreflightChecks(dispatch, sim, detectedStand, isDemoMode) : null;

  return (
    <div className={`app-shell ${miniMode ? "mini-mode" : ""} ${tabletMode && !miniMode ? "tablet-mode" : ""}`}>
      <header className="topbar">
        <div className="brand-mark">
          <span className="app-emblem" aria-hidden="true"><Plane size={21} strokeWidth={1.7} /></span>
          <div style={{ minWidth: 0 }}>
            <div className="brand-title">
              <span>{brand.brandName}</span>
              {onlineNetwork === "vatsim" && (
                <span className="badge ok" style={{ fontSize: 10, padding: "1px 6px" }}>
                  VATSIM
                </span>
              )}
            </div>
            <div className="brand-sub">
              {bootstrap
                ? tabletMode && !miniMode ? `${bootstrap.pilot.pilot_id} · AIRAC ${bootstrap.airac.cycle}` : `${bootstrap.pilot.pilot_id} · ${bootstrap.pilot.name}`
                : brand.airlineName}
            </div>
          </div>
        </div>

        {tabletMode && bootstrap && !miniMode && <div className="efb-header-flight" aria-label="Current flight status">
          <strong className="tabular" title={dispatch?`${dispatch.callsign} · ${dispatch.departure.icao} → ${dispatch.arrival.icao}`:'No flight selected'}>{dispatch?`${dispatch.callsign} · ${dispatch.departure.icao} → ${dispatch.arrival.icao}`:'No flight selected'}</strong>
          <span><span className={`sim-dot ${sim.connected?'connected':''}`} aria-hidden="true"/>{isDemoMode?'Demo session':view==='finished'?'Report filed':view==='active'?`${formatPhaseLabel(phase)} · ${!sim.connected?'Simulator offline':sim.is_paused?'Paused':'Tracking'}`:`Preflight · ${sim.connected?'Simulator connected':'Waiting for simulator'}`}</span>
        </div>}

        <div className="icon-row">
          {bootstrap&&!miniMode&&<button type="button" className={`icon-btn ${showRecovery?'active':''}`} aria-label="Flight recovery and upload receipts" aria-pressed={showRecovery} title="Flight recovery & receipts" onClick={()=>{setShowRecovery(v=>!v);setShowReplay(false);setShowRevision(false);setShowPacks(false);setShowClearance(false);setShowSettings(false);setShowApproach(false);}}><UploadCloud size={17}/></button>}
          {bootstrap&&dispatch&&!miniMode&&(engineRef.current?.wholeFlightTrace.samples.length??0)>0&&<button type="button" className={`icon-btn ${showReplay?'active':''}`} aria-label="Recorded flight replay" aria-pressed={showReplay} title="Recorded flight replay" onClick={()=>{setShowRecovery(false);setShowReplay(v=>!v);setShowRevision(false);}}><History size={17}/></button>}
          {!miniMode&&<button type="button" className={`icon-btn ${showPacks?'active':''}`} aria-label="Offline flight packs" aria-pressed={showPacks} title="Offline flight packs" onClick={()=>{setShowRecovery(false);setShowPacks(v=>!v);setShowReplay(false);setShowRevision(false);setShowClearance(false);setShowSettings(false);setShowApproach(false);}}><Archive size={17}/></button>}
          {bootstrap&&dispatch&&!miniMode&&<button type="button" className={`icon-btn ${showClearance?'active':''}`} aria-label="ATC clearance card" aria-pressed={showClearance} title="ATC clearance card" onClick={()=>{setShowRecovery(false);setShowClearance(v=>!v);setShowReplay(false);setShowRevision(false);setShowPacks(false);setShowSettings(false);setShowApproach(false);}}><NotebookPen size={17}/></button>}

          <button
            type="button"
            className={`icon-btn ${alwaysOnTop ? "active" : ""}`}
            aria-label={alwaysOnTop ? "Unpin window" : "Keep window on top"}
            aria-pressed={alwaysOnTop}
            title={alwaysOnTop ? "Unpin from top" : "Fix to top"}
            onClick={async () => {
              const next = !alwaysOnTop;
              setAlwaysOnTop(next);
              if ("__TAURI_INTERNALS__" in window) {
                const { invoke } = await import("@tauri-apps/api/core");
                await invoke("set_always_on_top", { enabled: next });
              }
            }}
          >
            {alwaysOnTop ? <PinOff size={15} /> : <Pin size={15} />}
          </button>

          {bootstrap && (
            <>
              <button
                type="button"
                className={`icon-btn ${tabletMode ? "active" : ""}`}
                aria-label={tabletMode ? "Switch to compact mode" : "Switch to Tablet EFB mode"}
                aria-pressed={tabletMode}
                title={tabletMode ? "Back to Compact View" : "Tablet EFB Mode"}
                onClick={async () => {
                  const next = !tabletMode;
                  setTabletMode(next);
                  setMiniMode(false);
                  setShowSettings(false);
                  if ("__TAURI_INTERNALS__" in window) {
                    const { invoke } = await import("@tauri-apps/api/core");
                    await invoke("set_window_mode", { mode: next ? "tablet" : "compact" });
                  }
                }}
              >
                <Tablet size={15} />
              </button>
              {!tabletMode && <button
                type="button"
                className={`icon-btn ${showMap ? "active" : ""}`}
                aria-label="Toggle map"
                aria-pressed={showMap}
                title={showMap ? "Hide map" : "Show map"}
                onClick={() => setShowMap((m) => !m)}
              >
                <MapIcon size={15} />
              </button>}
              <button
                type="button"
                className={`icon-btn ${miniMode ? "active" : ""}`}
                aria-label="Toggle compact mini bar"
                aria-pressed={miniMode}
                title={miniMode ? "Expand window" : "Compact Mini Bar"}
                onClick={async () => {
                  const next = !miniMode;
                  setMiniMode(next);
                  setShowPacks(false);setShowClearance(false);setShowApproach(false);
                  if (next) setTabletMode(false);
                  if ("__TAURI_INTERNALS__" in window) {
                    const { invoke } = await import("@tauri-apps/api/core");
                    await invoke("set_window_mode", { mode: next ? "mini" : "compact" });
                  }
                }}
              >
                {miniMode ? <Maximize2 size={15} /> : <Minimize2 size={15} />}
              </button>
              <button
                type="button"
                className={`icon-btn ${showSettings ? "active" : ""}`}
                aria-label={showSettings ? "Back to flight" : "Settings"}
                aria-pressed={showSettings}
                title="Settings"
                onClick={() => {setShowRecovery(false);setShowSettings((s) => !s);setShowReplay(false);setShowRevision(false);setShowPacks(false);setShowClearance(false);setShowApproach(false);}}
              >
                {showSettings ? <ArrowLeft size={17} /> : <Settings size={17} />}
              </button>
            </>
          )}
        </div>
      </header>

      {error && <div className="error-banner" role="alert">{error}{bootstrap&&submissionState==='failed'&&<button type="button" className="efb-pill-btn" onClick={()=>setShowRecovery(true)}>Open recovery</button>}</div>}
      {revision&&!miniMode&&<div className="briefing-refresh-notice" role="status"><span>SimBrief revision received. The selected plan is unchanged.</span><button type="button" className="efb-pill-btn" onClick={()=>setShowRevision(true)}>Review changes</button><button type="button" className="efb-pill-btn" onClick={keepSelectedBriefing}>Keep selected plan</button></div>}
      {briefingNotice&&<div className="briefing-refresh-notice" role="status">{briefingNotice}<button type="button" className="icon-btn" aria-label="Dismiss briefing notice" onClick={()=>setBriefingNotice('')}><X size={15}/></button></div>}
      {confirmClose && (
        <section className="card" style={{ border: "1px solid var(--watermelon)" }}>
          <div className="status-row">
            <span className="badge danger">Flight in Progress</span>
            <span className="muted">Are you sure you want to close?</span>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            Your flight is still tracking. You can hide OpenSim ACARS to the system tray instead, or close anyway (progress is journaled locally).
          </p>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              style={{ height: 36 }}
              onClick={() => setConfirmClose(false)}
            >
              Keep Flying
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ height: 36 }}
              onClick={async () => {
                setConfirmClose(false);
                if ("__TAURI_INTERNALS__" in window) {
                  const { invoke } = await import("@tauri-apps/api/core");
                  await invoke("hide_to_tray");
                }
              }}
            >
              Hide to Tray
            </button>
            <button
              type="button"
              className="btn btn-danger"
              style={{ height: 36 }}
              onClick={async () => {
                if ("__TAURI_INTERNALS__" in window) {
                  const { invoke } = await import("@tauri-apps/api/core");
                  await invoke("force_close_app");
                }
              }}
            >
              Close
            </button>
          </div>
        </section>
      )}
      {showClearance&&bootstrap&&dispatch&&<AtcClearanceCard key={workspaceFlight} scope={workspaceFlight} sim={sim} demo={isDemoMode} onClose={()=>setShowClearance(false)}/>}
      <SoftwareUpdateBanner updater={softwareUpdater} blocked={updateInstallBlocked({active:view==="active",starting:busy,interrupted:Boolean(interrupted),submissionPending:submissionState!=="idle"||Boolean(pendingFinishRef.current)})}/>

      <div className="app-content">
      {bootstrap&&showRecovery?<FlightRecovery demo={isDemoMode} session={interrupted??recoverySession} receipts={receipts} tracking={view==='active'} busy={busy} error={error} onResume={()=>void handleResumeInterrupted()} onRetry={()=>void retryRecoveryUpload()} onOpenReceipt={receipt=>void openExternalUrl(receipt.result.debrief_url)} onClose={()=>setShowRecovery(false)}/>:bootstrap&&showRevision&&revision?<BriefingRevision base={revision.base} incoming={revision.incoming} blocked={busy||!canAcceptRevision(dispatch,revision.base,revision.incoming,view==='active')} onAccept={acceptBriefingRevision} onKeep={keepSelectedBriefing}/>:bootstrap&&showReplay&&dispatch?<LocalReplay recording={engineRef.current?.checkpointRecording()??completedSession?.recording??interrupted?.recording??null} dispatch={dispatch} rules={ruleEvents} actions={actionEvents} theme={theme} demo={isDemoMode} onClose={()=>setShowReplay(false)}/>:showApproach && dispatch ? <ApproachWorkspace key={workspaceFlight} dispatch={dispatch} sim={sim} reports={metars} demo={isDemoMode} onClose={()=>setShowApproach(false)}/> : showPacks ? <FlightPackPanel account={bootstrap?workspaceAccount:null} scope={workspaceFlight} dispatch={dispatch} metars={metars} airac={bootstrap?.airac.cycle??""} demo={isDemoMode} onClose={()=>setShowPacks(false)}/> : !bootstrap ? (
        <form className="connection-screen efb-connect-screen" onSubmit={(event) => {
          event.preventDefault();
          if (!busy && apiKey.trim()) {try{const url=normalizeApiUrl(apiBaseUrl);void connect(new JgoApiAdapter(url,apiKey.trim()),false,{apiBaseUrl:url,apiKey:apiKey.trim(),rememberKey});}catch(error){setError(error instanceof Error?error.message:"Invalid airline URL.");}}
        }}>
          <div className="connection-symbol" aria-hidden="true"><Plane size={32} strokeWidth={1.4} /></div>
          <div>
            <h1>Connect your airline.</h1>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              Your {brand.airlineName} flight, ready beside your simulator.
            </p>
          </div>
          <div className="field">
            <label htmlFor="api-key">Pilot API Key</label>
            <input
              id="api-key"
              type="password"
              placeholder="Paste your pilot API key"
              autoComplete="off" spellCheck={false}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </div>
          <label className="status-row" style={{ cursor: "pointer" }}>
            <span className="muted">Remember API key on this PC</span>
            <input
              type="checkbox"
              checked={rememberKey}
              onChange={(e) => setRememberKey(e.target.checked)}
            />
          </label>
          <details className="connection-options"><summary>Connection settings</summary>
          <div className="field">
            <label htmlFor="api-base">API Endpoint</label>
            <input id="api-base" value={apiBaseUrl} onChange={(e) => setApiBaseUrl(e.target.value)} />
          </div>
          </details>
          <div className="stack">
            <button type="submit" className="btn btn-primary" disabled={busy || !apiKey.trim()}>
              {busy ? "Connecting…" : "Connect to airline"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => connect(new DemoApiAdapter(), true)}
            >
              Try a demo flight
            </button>
          </div>
        </form>
      ) : miniMode ? (
        <section className="mini-bar tabular">
          <div>
            <strong>{dispatch?.callsign ?? "No flight selected"}</strong>{dispatch && <> · {dispatch.departure.icao} → {dispatch.arrival.icao}</>}
            <div style={{ fontSize: 12, opacity: 0.85, textTransform: "capitalize" }}>
              {dispatch ? <>{view === "active" ? phase.replace("_", " ") : "Ready"} · {Math.round(sim.altitude_msl_ft)} ft · {Math.round(sim.gs_kt)} kt · {liveScore} pts</> : "Expand to choose your next flight"}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ height: 32, padding: "0 12px" }}
            onClick={async () => {
              setMiniMode(false);
              if ("__TAURI_INTERNALS__" in window) {
                const { invoke } = await import("@tauri-apps/api/core");
                await invoke("set_window_compact", { compact: false });
              }
            }}
          >
            Expand
          </button>
        </section>
      ) : tabletMode && !showSettings && view !== "finished" ? (
        <TabletEfbView
          siteContact={siteContact}
          lastSimSample={lastSimSample}
          onOpenReplay={()=>setShowReplay(true)}
          replaySamples={engineRef.current?.wholeFlightTrace.samples.length??0}
          approachSamples={appSamples}
          ownPilotId={bootstrap.pilot.id}
          ownPirepId={activePirepId}
          workspaceKey={workspaceFlight}
          onOpenApproach={()=>{setShowApproach(true);setShowClearance(false);}}
          theme={theme}
          view={view}
          phase={phase}
          sim={sim}
          dispatch={dispatch}
          siteDispatchUrl={siteDispatchUrl}
          preflight={preflight}
          interrupted={interrupted}
          oooi={oooi}
          liveScore={liveScore}
          submissionState={submissionState}
          isDemo={isDemoMode}
          onAdvanceDemo={handleStepDemoFlight}
          detectedStand={detectedStand}
          ruleEvents={ruleEvents}
          actionEvents={actionEvents}
          metars={metars}
          hoppieMessages={hoppieMessages}
          departureMetrics={engineRef.current?.departureMetrics ?? null}
          landingMetrics={engineRef.current?.landingMetrics ?? null}
          trackCoords={trackCoords}
          airacCycle={bootstrap.airac.cycle}
          airacAirports={airacAirports}
          pmtilesUrl={bootstrap.basemap.pmtiles_url}
          cartoKey={bootstrap.basemap.carto_key ?? null}
          apiBaseUrl={apiBaseUrl}
          apiKey={apiKey}
          busy={busy}
          onRefreshDispatch={() => void refreshDispatch()}
          onOpenSiteDispatch={() => void openExternalUrl(siteDispatchUrl)}
          onResumeInterrupted={handleResumeInterrupted}
          onDiscardInterrupted={async () => {
            await clearFlightJournal();
            setInterrupted(null);
          }}
          onStartFlight={() => void handleStartFlight()}
          onFinishFlight={() => void handleFinishFlight()}
          onCancelFlight={() => void handleCancelFlight()}
          onRefreshMetars={loadMetarsForDispatch}
          hoppieLogon={hoppieLogon}
          onPollHoppie={async () => {
            if (!dispatch || !hoppieLogon.trim()) return;
            const msgs = await pollHoppieInbox(hoppieLogon, dispatch.callsign);
            if (msgs.length > 0) setHoppieMessages((prev) => [...msgs, ...prev]);
          }}
          onRequestDatis={async (icao) => {
            if (!dispatch || !hoppieLogon.trim()) return;
            await requestHoppieDatis(hoppieLogon, dispatch.callsign, icao);
          }}
          onSendLoadsheetTelex={async () => {
            if (!dispatch || !hoppieLogon.trim()) return;
            await sendHoppieMessage(
              hoppieLogon,
              "JGOOPS",
              dispatch.callsign,
              "telex",
              formatLoadsheetTelex(dispatch),
            );
          }}
          onSendCpdlcReply={async (atcStation, reply, incomingPacket) => {
            if (!dispatch || !hoppieLogon.trim()) return;
            await sendCpdlcQuickReply(hoppieLogon, dispatch.callsign, atcStation, reply, incomingPacket);
          }}
          onSendTelex={async (toCallsign, text) => {
            if (!dispatch || !hoppieLogon.trim() || !toCallsign.trim() || !text.trim()) return;
            await sendHoppieMessage(hoppieLogon, dispatch.callsign, toCallsign, "telex", text);
          }}
          onExitToCompact={async () => {
            setTabletMode(false);
            if ("__TAURI_INTERNALS__" in window) {
              const { invoke } = await import("@tauri-apps/api/core");
              await invoke("set_window_mode", { mode: "compact" });
            }
          }}
          onSwitchToMini={async () => {
            setTabletMode(false);
            setMiniMode(true);
            if ("__TAURI_INTERNALS__" in window) {
              const { invoke } = await import("@tauri-apps/api/core");
              await invoke("set_window_mode", { mode: "mini" });
            }
          }}
        />
      ) : (
        <>
          {view === "active" && !sim.connected && !isDemoMode && (
            <div className="card" style={{ padding: "10px 14px" }}>
              <div className="status-row">
                <span className="badge warn">Sim Disconnected</span>
                <span className="muted">Flight safely journaled — relaunch MSFS to resume.</span>
              </div>
            </div>
          )}

          {showSettings && <SettingsWorkspace context={`${brand.airlineName} · AIRAC ${bootstrap.airac.cycle}`} onClose={()=>setShowSettings(false)} notice={preferencesError} sections={[
 {id:"connection",label:"Aircraft & simulator",description:"Manage airline access, your simulator and the readings ACARS is receiving.",content:<>
 <ConnectionSettings connection={{apiBaseUrl,apiKey,rememberKey}} busy={busy} blocked={view==="active"||Boolean(interrupted)||submissionState!=="idle"||Boolean(pendingFinishRef.current)} onSave={changeConnection}/>
              <div className="row settings-provider">
                <button
                  type="button"
                  className={`btn ${simProvider === "msfs" ? "btn-primary" : "btn-secondary"}`}
                  style={{ height: 36 }}
                  disabled={view === "active"} aria-pressed={simProvider === "msfs"} onClick={() => setSimProvider("msfs")}
                >
                  MSFS (SimConnect)
                </button>
                <button
                  type="button"
                  className={`btn ${simProvider === "xplane" ? "btn-primary" : "btn-secondary"}`}
                  style={{ height: 36 }}
                  disabled={view === "active"} aria-pressed={simProvider === "xplane"} onClick={() => setSimProvider("xplane")}
                >
                  X-Plane (UDP)
                </button>
              </div>
<AircraftCompatibilityPanel snapshot={sim} demo={isDemoMode} appVersion={brand.appVersion}/></>},
 {id:"flight",label:"Flight preferences",description:"Choose when recording and submission begin.",content:<>
              <label className="settings-toggle-row">
                <span><strong>Start recording automatically</strong><small>Begin tracking on pushback or engine start.</small></span>
                <input
                  type="checkbox"
                  checked={autoStart}
                  onChange={(e) => setAutoStart(e.target.checked)}
                />
              </label>
              <label className="settings-toggle-row">
                <span><strong>Submit after shutdown</strong><small>File the report automatically at the end of the flight.</small></span>
                <input
                  type="checkbox"
                  checked={autoFile}
                  onChange={(e) => setAutoFile(e.target.checked)}
                />
              </label>

</>},
 {id:"appearance",label:"Display & sound",description:"Set the cabin audio and appearance for your workspace.",content:<>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 36 }}
                  onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
                >
                  {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
                  {theme === "dark" ? "Light Theme" : "Dark Theme"}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 36 }}
                  onClick={() => {
                    const next = !audioEnabled;
                    setAudioEnabled(next);
                    audioRef.current.enabled = next;
                  }}
                >
                  {audioEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                  {audioEnabled ? "PA Audio ON" : "PA Audio Muted"}
                </button>
              </div>
</>},
 {id:"integrations",label:"Connected services",description:"Manage communications, flight sharing and your tablet connection.",content:<>
              <label className="settings-toggle-row">
                <span><strong>Discord flight status</strong><small>Share your current flight through Rich Presence.</small></span>
                <input
                  type="checkbox"
                  checked={discordRpcEnabled}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setDiscordRpcEnabled(next);
                    if (!next && "__TAURI_INTERNALS__" in window) {
                      void import("@tauri-apps/api/core").then(({ invoke }) =>
                        invoke("discord_clear_presence"),
                      );
                    }
                  }}
                />
              </label>
              <div className="field">
                <label htmlFor="hoppie-logon">Hoppie ACARS Logon Code</label>
                <input
                  id="hoppie-logon"
                  type="password"
                  placeholder="Optional — enables CPDLC / Telex / D-ATIS"
                  value={hoppieLogon}
                  onChange={(e) => {
                    const val = e.target.value;
                    setHoppieLogon(val);
                  }}
                />
              </div>

              <div className="stack settings-tablet-server">
                <div className="status-row">
                  <strong style={{ fontSize: 12 }}>Tablet EFB Browser (LAN)</strong>
                  <span className={`badge ${tabletInfo?.running ? "ok" : ""}`}>
                    {tabletInfo?.running ? "Online" : "Stopped"}
                  </span>
                </div>
                {tabletInfo?.running ? (
                  <>
                    <div className="metar-line tabular" style={{ fontWeight: 700 }}>
                      {tabletInfo.lan_url}
                    </div>
                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ height: 36 }}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(tabletInfo.lan_url);
                            setTabletCopied(true);
                            window.setTimeout(() => setTabletCopied(false), 2000);
                          } catch {
                            // ignore
                          }
                        }}
                      >
                        {tabletCopied ? "Copied!" : "Copy URL"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 36 }}
                        onClick={() => void openExternalUrl(tabletInfo.local_url)}
                      >
                        Open <ExternalLink size={13} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger"
                        style={{ height: 36, flex: "0 0 auto", padding: "0 12px" }}
                        onClick={async () => {
                          if ("__TAURI_INTERNALS__" in window) {
                            const { invoke } = await import("@tauri-apps/api/core");
                            const info = await invoke<{
                              running: boolean;
                              port: number;
                              lan_url: string;
                              local_url: string;
                            }>("tablet_stop_server");
                            setTabletInfo(info);
                          }
                        }}
                      >
                        Stop
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ height: 36 }}
                    onClick={async () => {
                      if (!("__TAURI_INTERNALS__" in window)) {
                        setError("Tablet EFB LAN server is only available in the Windows desktop app.");
                        return;
                      }
                      try {
                        const { invoke } = await import("@tauri-apps/api/core");
                        const info = await invoke<{
                          running: boolean;
                          port: number;
                          lan_url: string;
                          local_url: string;
                        }>("tablet_start_server", { port: 17890 });
                        setTabletInfo(info);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : "Could not start Tablet EFB server.");
                      }
                    }}
                  >
                    <Tablet size={14} /> Start Tablet Browser Server
                  </button>
                )}
              </div>

              {bootstrap.navigraph?.enabled && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 36 }}
                  onClick={() => void openExternalUrl(bootstrap.navigraph!.connect_url)}
                >
                  {bootstrap.navigraph.linked ? "Navigraph Linked · Manage" : "Link Navigraph on JGO"}{" "}
                  <ExternalLink size={13} />
                </button>
              )}

</>},
 {id:"airports",label:"Installed airports",description:"Sync your installed scenery with the airline's airport catalogue.",content:<>
              <div className="field">
                <label htmlFor="scenery-folder">Installed Airport Scanner (MSFS Community)</label>
                <input
                  id="scenery-folder"
                  placeholder="C:\Users\...\Packages\Community"
                  value={sceneryFolder}
                  onChange={(e) => setSceneryFolder(e.target.value)}
                />
              </div>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ height: 36 }}
                  disabled={busy}
                  onClick={async () => {
                    if ("__TAURI_INTERNALS__" in window) {
                      const { invoke } = await import("@tauri-apps/api/core");
                      const detected = await invoke<string[]>("detect_scenery_folders");
                      if (detected.length > 0) {
                        setSceneryFolder(detected[0]);
                        setSceneryStatus(`Auto-detected ${detected.length} MSFS folder(s).`);
                      } else {
                        setSceneryStatus("No MSFS UserCfg.opt found — paste folder manually.");
                      }
                    } else {
                      setSceneryStatus("Auto-detect runs inside the Windows desktop app.");
                    }
                  }}
                >
                  Auto-Detect
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ height: 36 }}
                  disabled={busy || !sceneryFolder.trim()}
                  onClick={handleScanScenery}
                >
                  <FolderSearch size={14} /> Scan &amp; Sync
                </button>
              </div>
              {sceneryStatus && <div className="muted">{sceneryStatus}</div>}

</>},
 {id:"support",label:"App & support",description:"Check your version, export diagnostics or disconnect your account.",content:<><SoftwareUpdatePreferences updater={softwareUpdater} version={brand.appVersion}/>
              <div className="row">
                <SupportExport getReport={getSupportReport}/>
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ height: 36 }}
                  disabled={view==='active'||Boolean(interrupted)||submissionState!=="idle"||busy}
                  title={view==='active'||interrupted?'Finish or recover this flight before signing out':undefined}
                  onClick={() => {
                    if(view==='active'||interrupted||submissionState!=="idle"||busy)return;
                    try {
                      localStorage.removeItem("jgo_acars_creds_v1");
                    } catch {
                      // ignore
                    }
                    setAdapter(null);
                    setBootstrap(null);
                    setDispatch(null);
                    setView("idle");
                    setShowSettings(false);
                  }}
                >
                  <LogOut size={14} /> Sign out
                </button>
              </div>
</>},
 ]}/>}

          {!showSettings && <>
          {interrupted && view === "idle" && <section className="card"><strong>Saved flight needs attention</strong><p>{interrupted.dispatch.departure.icao} → {interrupted.dispatch.arrival.icao} · {interrupted.pending_finish_payload?'Upload pending':'Interrupted recording'}</p><button type="button" className="btn btn-primary" onClick={()=>setShowRecovery(true)}>Open flight recovery</button></section>}

          {view === "finished" && finishResult ? (
            <section className="card efb-receipt">
              <header className="workspace-page-heading"><h1>{isDemoMode ? "Demo flight complete." : "Flight recorded."}</h1><p>{isDemoMode ? "This was a simulation. No report was sent to the airline." : "Your report has been received by the airline."}</p></header>
              {dispatch && <div className="receipt-route"><strong>{dispatch.departure.icao}</strong><Plane size={24} aria-hidden="true"/><strong>{dispatch.arrival.icao}</strong></div>}
              <div className="status-row">
                <span className="badge ok">
                  <CheckCircle2 size={14} /> {isDemoMode ? "Demo report" : "PIREP Filed"}
                </span>
                <span className="tabular" style={{ fontWeight: 700 }}>
                  Score {finishResult.score} pts
                </span>
              </div>
              {lastLandingSummary && (
                <div className="metar-line tabular" style={{ fontWeight: 600 }}>
                  {lastLandingSummary}
                </div>
              )}
              <FlightCoaching input={coachingInput} demo={isDemoMode}/>
              <button type="button" className="btn btn-secondary" onClick={()=>setShowReplay(true)}><History size={17}/>Replay recorded flight</button>
              <div className="stack">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    void openExternalUrl(finishResult.debrief_url);
                    resetToDispatch();
                  }}
                >
                  View Full Debrief on JGO <ExternalLink size={15} />
                </button>
                <button type="button" className="btn btn-secondary" onClick={resetToDispatch}>
                  Back to Dispatch
                </button>
              </div>
            </section>
          ) : !dispatch ? (
            <section className="card efb-empty-flight">
              <strong>No active flight booked</strong>
              <p className="muted" style={{ margin: 0 }}>
                Book any route, tour leg, or charter on JGO — ACARS checks automatically every 30s.
              </p>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void openExternalUrl(siteDispatchUrl)}
                >
                  Open JGO Dispatch <ExternalLink size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={refreshDispatch}
                >
                  <RefreshCw size={14} /> Refresh
                </button>
              </div>
            </section>
          ) : (
            <main className={`flight-surface ${deckTab === "flight" ? "flight-focused" : ""} ${deckTab === "flight" && showPreflight && view === "idle" ? "checking" : ""}`}>
              {view === "idle" && preflight && <div className="departure-action">
                <button type="button" className="btn btn-primary" disabled={busy || !preflight.canStart} onClick={handleStartFlight}>
                  <Plane size={17} aria-hidden="true" /> Start flight
                </button>
              </div>}
              {/* Persistent route overview */}
              <div className="hero-header">
                <div className="status-row">
                  <span className="flight-ident">{dispatch.callsign}<span className={`flight-state ${view === "active" ? "tracking" : ""}`}>{view === "active" ? "Tracking" : "Preflight"}</span></span>
                  <span className="muted">
                    {detectedStand ? `${detectedStand} · ` : ""}
                    {dispatch.aircraft
                      ? `${dispatch.aircraft.icao} · ${dispatch.aircraft.registration}`
                      : "Aircraft TBD"}
                  </span>
                </div>
                <div className="route-row">
                  <div>
                    <div className="icao">{dispatch.departure.icao}</div>
                    <div className="muted">{dispatch.departure.name}</div>
                    {(dispatch.simbrief.departure_rwy || dispatch.simbrief.sid) && (
                      <div className="route-proc">
                        {dispatch.simbrief.departure_rwy ? `RWY ${dispatch.simbrief.departure_rwy}` : ""}
                        {dispatch.simbrief.departure_rwy && dispatch.simbrief.sid ? " · " : ""}
                        {dispatch.simbrief.sid ? `SID ${dispatch.simbrief.sid}` : ""}
                      </div>
                    )}
                  </div>
                  <div className="route-connector" aria-label="Planned flight time"><Plane size={19} strokeWidth={1.5} aria-hidden="true" /><span>{dispatch.simbrief.planned_flight_time_min ? `${Math.floor(dispatch.simbrief.planned_flight_time_min / 60)}h ${dispatch.simbrief.planned_flight_time_min % 60}m` : "Flight route"}</span></div>
                  <div style={{ textAlign: "right" }}>
                    <div className="icao">{dispatch.arrival.icao}</div>
                    <div className="muted">{dispatch.arrival.name}</div>
                    {(dispatch.simbrief.star || dispatch.simbrief.arrival_rwy) && (
                      <div className="route-proc">
                        {dispatch.simbrief.star ? `STAR ${dispatch.simbrief.star}` : ""}
                        {dispatch.simbrief.star && dispatch.simbrief.arrival_rwy ? " · " : ""}
                        {dispatch.simbrief.arrival_rwy ? `RWY ${dispatch.simbrief.arrival_rwy}` : ""}
                      </div>
                    )}
                  </div>
                </div>

                {view === "active" &&
                  dispatch.departure.lat !== null &&
                  dispatch.departure.lon !== null &&
                  dispatch.arrival.lat !== null &&
                  dispatch.arrival.lon !== null && (() => {
                    const totalNm = Math.max(
                      1,
                      haversineNm(
                        dispatch.departure.lat!,
                        dispatch.departure.lon!,
                        dispatch.arrival.lat!,
                        dispatch.arrival.lon!,
                      ),
                    );
                    const remNm = haversineNm(
                      sim.lat,
                      sim.lon,
                      dispatch.arrival.lat!,
                      dispatch.arrival.lon!,
                    );
                    const pct = Math.max(0, Math.min(100, Math.round(((totalNm - remNm) / totalNm) * 100)));
                    const gs = sim.gs_kt > 40 ? sim.gs_kt : 0;
                    const remMin = gs > 0 ? Math.round((remNm / gs) * 60) : null;
                    const etaUtc =
                      remMin !== null ? fmtUtc(new Date(Date.now() + remMin * 60000).toISOString()) : "--:--";
                    const todDistNm = Math.max(
                      0,
                      ((sim.altitude_msl_ft - (dispatch.arrival.elevation_ft ?? 0)) / 1000) * 3,
                    );
                    const toTodNm = Math.round(remNm - todDistNm);

                    return (
                      <div className="stack" style={{ gap: 5 }}>
                        <div className="progress-track">
                          <div className="progress-fill" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="status-row tabular" style={{ fontSize: 11, opacity: 0.88 }}>
                          <span>
                            {pct}% · {Math.round(remNm)} NM rem
                          </span>
                          <span>
                            {phase === "cruise" && toTodNm > 0 && toTodNm < 120
                              ? `TOD ${toTodNm} NM · `
                              : ""}
                            ETA {etaUtc}Z
                          </span>
                        </div>
                      </div>
                    );
                  })()}
              </div>

              <div className="compact-flight-tools"><button type="button" className="efb-pill-btn" onClick={()=>setShowApproach(true)}>Approach workspace</button>{(engineRef.current?.landingMetrics.landing_count??0)>0&&<button type="button" className="efb-pill-btn" onClick={()=>setDeckTab('log')}>Landing review</button>}</div>
              {/* Integrated Map */}
              {showMap && (
                <FlightMap
                  ownPilotId={bootstrap.pilot.id}
                  ownPirepId={activePirepId}
                  theme={theme}
                  dispatch={dispatch}
                  sim={sim}
                  trackCoords={trackCoords}
                  airacAirports={airacAirports}
                  pmtilesUrl={bootstrap.basemap.pmtiles_url}
                  cartoKey={bootstrap.basemap.carto_key ?? null}
                  apiBaseUrl={apiBaseUrl}
                  apiKey={apiKey}
                />
              )}

              {/* Flat Operational Telemetry Grid */}
              <div className="telemetry-strip tabular">
                <div className="telemetry-cell">
                  <div className="metric-label">Phase</div>
                  <div className="metric-value">
                    {view === "active" ? formatPhaseLabel(phase) : "Ready"}
                  </div>
                </div>
                <div className="telemetry-cell">
                  <div className="metric-label">Altitude</div>
                  <div className="metric-value">{sim.connected || isDemoMode ? `${Math.round(sim.altitude_msl_ft).toLocaleString()} ft` : "—"}</div>
                </div>
                <div className="telemetry-cell">
                  <div className="metric-label">Ground Speed</div>
                  <div className="metric-value">{sim.connected || isDemoMode ? `${Math.round(sim.gs_kt)} kt` : "—"}</div>
                </div>
              </div>

              {/* Segmented Workspace Body */}
              <div className="flight-body">
                <div className={`deck-panel ${deckTab === "flight" ? "flight-panel" : ""}`} key={deckTab} role="tabpanel" id={`workspace-panel-${deckTab}`} aria-labelledby={`workspace-tab-${deckTab}`} tabIndex={0}>
                {deckTab === "flight" && view === "idle" && preflight && <div className="stack preflight-content">
                  {showPreflight && <h2 className="checks-title">Before departure</h2>}
                  <button type="button" className="preflight-toggle status-row" aria-expanded={showPreflight} onClick={() => setShowPreflight(value => !value)}>
                    <span className={`badge ${preflight.blockerCount ? "danger" : preflight.warningCount ? "warn" : "ok"}`}>
                      {preflight.blockerCount ? `${preflight.blockerCount} check${preflight.blockerCount > 1 ? "s" : ""} need attention` : preflight.warningCount ? `${preflight.warningCount} advisory check${preflight.warningCount > 1 ? "s" : ""}` : "Preflight checks passed"}
                    </span>
                    <span className="muted">{showPreflight ? "Back to overview" : "View checks"}</span>
                  </button>
                  {(showPreflight || preflight.items.some(item => item.severity !== "pass")) && <div className="preflight-checks">
                    {(showPreflight ? preflight.items : preflight.items.filter(item => item.severity !== "pass").sort((a,b) => Number(b.severity === "block") - Number(a.severity === "block")).slice(0,2)).map(item => <div key={item.id} className="list-row">
                      <span><strong>{item.label}</strong><span className="check-detail">{item.detail}</span></span>
                      <span className={`badge ${item.severity === "block" ? "danger" : item.severity === "warn" ? "warn" : "ok"}`}>{item.severity === "pass" ? "Passed" : item.severity === "block" ? "Required" : "Advisory"}</span>
                    </div>)}
                  </div>}
                  {!showPreflight && <div className="row departure-tools">
                    <button type="button" className="btn btn-secondary" disabled={busy} onClick={refreshDispatch}><RefreshCw size={13} /> Refresh flight</button>
                    <button type="button" className="btn btn-secondary" onClick={() => void openExternalUrl(dispatch.site_dispatch_url)}>Flight on website <ExternalLink size={13} /></button>
                  </div>}
                </div>}

                {deckTab === "flight" && view === "active" && (
                  <div className="stack">
                    <div className="oooi-strip tabular muted">
                      <div>
                        OUT<strong>{fmtUtc(oooi.out_utc)}</strong>
                      </div>
                      <div>
                        OFF<strong>{fmtUtc(oooi.off_utc)}</strong>
                      </div>
                      <div>
                        ON<strong>{fmtUtc(oooi.on_utc)}</strong>
                      </div>
                      <div>
                        IN<strong>{fmtUtc(oooi.in_utc)}</strong>
                      </div>
                    </div>

                    {isDemoMode && demoStepRef.current < DEMO_STEPS.length && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 36 }}
                        onClick={handleStepDemoFlight}
                      >
                        <Play size={14} /> Advance Demo Phase ({demoStepRef.current + 1}/
                        {DEMO_STEPS.length})
                      </button>
                    )}

                    <div className="field">
                      <input
                        id="pilot-comment"
                        aria-label="Optional flight report note"
                        placeholder="Optional PIREP note (ATC, weather, diversion)…"
                        value={pilotComment}
                        onChange={(e) => setPilotComment(e.target.value)}
                      />
                    </div>
                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={busy}
                        onClick={handleFinishFlight}
                      >
                        Finish &amp; File PIREP
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger"
                        style={{ flex: "0 0 auto", padding: "0 14px" }}
                        disabled={busy}
                        onClick={handleCancelFlight}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {deckTab === "metar" && (
                  <div className="stack">
                    <div className="status-row">
                      <span className="muted">Live Weather (VATSIM METAR)</span>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ height: 28, padding: "0 10px", fontSize: 11 }}
                        onClick={() => void loadMetarsForDispatch()}
                      >
                        Refresh
                      </button>
                    </div>
                    {metars.length === 0 ? (
                      <div className="muted">Loading METARs…</div>
                    ) : (
                      metars.map((m) => (
                        <div key={m.icao} className="metar-line">
                          <strong>{m.icao}:</strong> {m.raw}
                        </div>
                      ))
                    )}
                  </div>
                )}

                {deckTab === "log" && (
                  <div className="stack" style={{ gap: 6 }}>
                    <FlightCoaching input={coachingInput} demo={isDemoMode}/>
                    {ruleEvents.length === 0 && actionEvents.length === 0 && <div className="empty-events"><CheckCircle2 size={26} strokeWidth={1.3} aria-hidden="true" /><h2>No events recorded</h2><p>Flight checks and aircraft actions appear here as they happen.</p></div>}
                    <div className="status-row muted tabular">
                      <span>Profile: {activeProfileName}</span>
                      <span>
                        COM1 {sim.com1_mhz ? sim.com1_mhz.toFixed(3) : "---"} · SQK {sim.squawk ?? "----"}
                      </span>
                    </div>
                    {sim.nav1_mhz != null && (
                      <div className="status-row muted tabular">
                        <span>
                          COM2 {sim.com2_mhz ? sim.com2_mhz.toFixed(3) : "---"} · NAV1{" "}
                          {sim.nav1_mhz.toFixed(2)} · NAV2 {sim.nav2_mhz ? sim.nav2_mhz.toFixed(2) : "---"}
                        </span>
                        <span>
                          XPDR {["OFF", "STBY", "TEST", "ON", "ALT", "GND"][sim.transponder_mode ?? 1] ?? "STBY"}
                        </span>
                      </div>
                    )}
                    {engineRef.current && (
                      <>
                        {engineRef.current.departureMetrics.pushback_qnh_hpa != null && (
                          <div className="list-row tabular">
                            <span>
                              Pushback QNH: <strong>{engineRef.current.departureMetrics.pushback_qnh_hpa} hPa</strong>
                              {engineRef.current.departureMetrics.metar_qnh_hpa != null
                                ? ` (METAR Q${engineRef.current.departureMetrics.metar_qnh_hpa})`
                                : ""}
                            </span>
                            {engineRef.current.departureMetrics.qnh_match != null && (
                              <span
                                className={`badge ${
                                  engineRef.current.departureMetrics.qnh_match ? "ok" : "warn"
                                }`}
                              >
                                {engineRef.current.departureMetrics.qnh_match ? "MATCH" : "MISMATCH"}
                              </span>
                            )}
                          </div>
                        )}
                        {engineRef.current.departureMetrics.takeoff_wind_kt != null && (
                          <div className="list-row tabular">
                            <span>Takeoff Wind</span>
                            <strong>
                              {String(engineRef.current.departureMetrics.takeoff_wind_dir_deg ?? 0).padStart(3, "0")}° /{" "}
                              {engineRef.current.departureMetrics.takeoff_wind_kt} kt
                            </strong>
                          </div>
                        )}
                        {engineRef.current.departureMetrics.rotation_ias_kt != null && (
                          <div className="list-row tabular">
                            <span>Rotation Speed</span>
                            <strong>
                              {engineRef.current.departureMetrics.rotation_ias_kt} kt
                              {engineRef.current.departureMetrics.planned_vr_kt != null
                                ? ` (VR ${engineRef.current.departureMetrics.planned_vr_kt} kt · ${
                                    (engineRef.current.departureMetrics.rotation_delta_kt ?? 0) >= 0 ? "+" : ""
                                  }${engineRef.current.departureMetrics.rotation_delta_kt} kt)`
                                : ""}
                            </strong>
                          </div>
                        )}
                      </>
                    )}
                    {ruleEvents.length === 0 && actionEvents.length === 0 ? (
                      <div className="muted">No rule flags or switch actions logged yet.</div>
                    ) : (
                      <>
                        {ruleEvents.map((ev, idx) => (
                          <div key={`r-${idx}`} className="list-row">
                            <span>{ev.rule_name}</span>
                            <span className="badge danger tabular">{ev.points}</span>
                          </div>
                        ))}
                        {actionEvents
                          .slice(-10)
                          .reverse()
                          .map((ev, idx) => (
                            <div key={`a-${idx}`} className="list-row">
                              <span>
                                {ev.label} <strong>{ev.value}</strong>
                              </span>
                              <span className="muted tabular">{fmtUtc(ev.timestamp_utc)}Z</span>
                            </div>
                          ))}
                      </>
                    )}
                  </div>
                )}

                {deckTab === "hoppie" && (
                  <div className="stack">
                    {!hoppieLogon.trim() ? (
                      <div className="muted">
                        Add your Hoppie logon code in Settings (gear icon) to enable CPDLC / Telex / D-ATIS.
                      </div>
                    ) : (
                      <>
                        <div className="row">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ height: 34 }}
                            onClick={async () => {
                              const msgs = await pollHoppieInbox(hoppieLogon, dispatch.callsign);
                              if (msgs.length > 0) {
                                setHoppieMessages((prev) => [...msgs, ...prev]);
                                setHoppieStatus(`Received ${msgs.length} message(s).`);
                              } else {
                                setHoppieStatus("No new Hoppie messages.");
                              }
                            }}
                          >
                            Poll Inbox
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ height: 34 }}
                            onClick={async () => {
                              const resp = await sendHoppieMessage(
                                hoppieLogon,
                                dispatch.callsign,
                                "SERVER",
                                "inforeq",
                                `vatatis ${dispatch.arrival.icao}`,
                              );
                              setHoppieStatus(`D-ATIS ${dispatch.arrival.icao}: ${resp}`);
                            }}
                          >
                            D-ATIS {dispatch.arrival.icao}
                          </button>
                        </div>
                        <div className="row">
                          <input
                            style={{
                              height: 36,
                              padding: "0 10px",
                              borderRadius: 9,
                              border: "1px solid var(--pilot-border)",
                              background: "var(--pilot-surface-subtle)",
                              color: "var(--pilot-ink)",
                              maxWidth: 100,
                            }}
                            placeholder="TO"
                            value={hoppieTo}
                            onChange={(e) => setHoppieTo(e.target.value)}
                          />
                          <input
                            style={{
                              height: 36,
                              padding: "0 10px",
                              borderRadius: 9,
                              border: "1px solid var(--pilot-border)",
                              background: "var(--pilot-surface-subtle)",
                              color: "var(--pilot-ink)",
                            }}
                            placeholder="Telex message…"
                            value={hoppieText}
                            onChange={(e) => setHoppieText(e.target.value)}
                          />
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ height: 36 }}
                          disabled={!hoppieText.trim()}
                          onClick={async () => {
                            const resp = await sendHoppieMessage(
                              hoppieLogon,
                              dispatch.callsign,
                              hoppieTo || "SERVER",
                              "telex",
                              hoppieText,
                            );
                            setHoppieStatus(`Sent to ${hoppieTo}: ${resp}`);
                            setHoppieText("");
                          }}
                        >
                          Send Telex
                        </button>
                        {hoppieStatus && <div className="metar-line">{hoppieStatus}</div>}
                        {hoppieMessages.slice(0, 5).map((m, idx) => (
                          <div key={idx} className="metar-line">
                            <strong>
                              {m.from} ({m.type}):
                            </strong>{" "}
                            {m.packet}
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                )}
                </div>
                <WorkspaceTabs value={deckTab} eventCount={ruleEvents.length + actionEvents.length}
                  onChange={(tab) => { setDeckTab(tab); if (tab === "metar" && metars.length === 0) void loadMetarsForDispatch(); }} />
              </div>
            </main>
          )}
          </>}
        </>
      )}
      </div>
      {!miniMode && !(tabletMode && bootstrap) && <footer className="app-statusbar"><span><span className={`sim-dot ${sim.connected ? "connected" : ""}`} aria-hidden="true" />{isDemoMode ? "Demo session" : view === "active" ? `Flight active · ${sim.connected ? formatPhaseLabel(phase) : "simulator offline"}` : sim.connected ? "Simulator connected" : "Waiting for simulator"}</span><span>{bootstrap ? `AIRAC ${bootstrap.airac.cycle}` : `v${brand.appVersion}`}</span></footer>}
    </div>
  );
}
