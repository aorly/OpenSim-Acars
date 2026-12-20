import {NightSwitch,useDisplayMode} from "./components/DisplayMode";
import {archiveRecording,archiveIndex,localReplay,type ArchiveEntry} from "./services/recordingArchive";
import {retryDelay} from "./services/flightRecovery";
import {LocalDatabaseSettings} from "./components/LocalDatabaseSettings";
import {useClearanceSync} from './services/clearanceSync';
import {detectAtisNetwork,type AtisReport} from './services/networkAtis';
import {desktopGround,navSource} from "./services/localMapGround";
import {fetchGroundLayout,type GroundLayout} from "./services/groundLayout";
import { QRCodeSVG } from "qrcode.react";
import {FlightRecovery} from "./components/FlightRecovery";
import {debriefLink,recoveryIdentity,submissionReceipts,submitSavedRecording,type SubmissionReceipt} from "./services/flightRecovery";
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
import { useEffect, useMemo, useRef, useState } from "react";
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
  Moon,
  Pin,
  PinOff,
  Plane,
  Settings,
  Sun,
  Tablet,
  Volume2,
  VolumeX,
} from "lucide-react";
import brand from "../brand.config.json";
import {ConnectionSettings} from "./components/ConnectionSettings";
import {defaultPreferences,loadPreferences,savePreferences,loadConnection,saveConnection,normalizeApiUrl,type AirlineConnection} from "./services/preferences";
import { SettingsWorkspace } from "./components/SettingsWorkspace";
import { AircraftCompatibilityPanel } from "./components/AircraftCompatibilityPanel";
import {PlanningProvider} from "./components/QuickPlanning";
import { TabletEfbView } from "./components/TabletEfbView";
import { loadCachedAiracPack, syncAiracPackIfNeeded, type AiracAirport } from "./engine/airacCache";
import { AircraftActionMonitor, matchAircraftProfile, normalizeAircraftSnapshot } from "./engine/aircraftProfiles";
import { CabinAudioEngine } from "./engine/cabinAudio";
import { FlightEngine, haversineNm } from "./engine/flightEngine";
import { clearFlightJournal, loadInterruptedFlight, saveFlightSnapshot } from "./engine/journal";
import { evaluatePreflightChecks } from "./engine/preflightChecks";
import { DemoApiAdapter, JgoApiAdapter, type BackendAdapter } from "./services/acarsApi";
import {useRadio} from "./components/useRadio";
import {requestHoppieDatis} from "./services/hoppieService";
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
  const [regularTheme,setTheme]=useState(initialPreferences.theme);
  const display=useDisplayMode(regularTheme);
  const theme=display.theme;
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
  const [uploadStep,setUploadStep]=useState("");
  const [recoverySession,setRecoverySession]=useState<PersistedFlightSession|null>(null);
  const [completedSession,setCompletedSession]=useState<PersistedFlightSession|null>(null);
  const [showRecovery,setShowRecovery]=useState(false);
  const [receipts,setReceipts]=useState<SubmissionReceipt[]>([]);
  const submissionBusyRef=useRef(false);

  const [sim, setSim] = useState<SimSnapshot>(DEFAULT_SNAPSHOT);
  const [view, setView] = useState<ViewState>("idle");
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
  const [archive,setArchive]=useState<string[]>([]);
  const [archiveReplay,setArchiveReplay]=useState<{account:string;entry:ArchiveEntry}|null>(null);
  const [archiveWarning,setArchiveWarning]=useState("");
  const [showReplay,setShowReplay]=useState(false);
  const [replayAt,setReplayAt]=useState<number>();
  useEffect(()=>{if(!showReplay)setReplayAt(undefined)},[showReplay]);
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
  const [showSettings, setShowSettings] = useState(false);
  const [showPacks,setShowPacks]=useState(false);
  const [showApproach,setShowApproach]=useState(false);
  const [showClearance,setShowClearance]=useState(false);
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
  const [atisHistory,setAtisHistory]=useState<{scope:string;reports:AtisReport[]}>({scope:'',reports:[]});
  const [vaultReady,setVaultReady]=useState(false);
  useEffect(()=>{
    if(!vaultReady || !("__TAURI_INTERNALS__" in window))return;
    const t=setTimeout(()=>{void import("@tauri-apps/api/core").then(({invoke})=>invoke("secret_write",{name:"hoppie",value:hoppieLogon})).catch(()=>setPreferencesError("Hoppie credential could not be saved."));},250);
    return ()=>clearTimeout(t);
  },[hoppieLogon,vaultReady]);
  useEffect(()=>{
    if(vaultReady && !rememberKey && "__TAURI_INTERNALS__" in window)void import("@tauri-apps/api/core").then(({invoke})=>invoke("secret_write",{name:"airline",value:""})).catch(()=>setPreferencesError("Could not forget the saved airline key."));
  },[rememberKey,vaultReady]);

  const [airacAirports, setAiracAirports] = useState<AiracAirport[]>(
    () => loadCachedAiracPack(initialConnection.apiBaseUrl)?.airports ?? [],
  );
  const [trackCoords, setTrackCoords] = useState<Array<[number, number]>>([]);
  const [sceneryFolder, setSceneryFolder] = useState(initialPreferences.sceneryFolder);
  const [sceneryStatus, setSceneryStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const softwareUpdater=useSoftwareUpdates();
  const [confirmClose, setConfirmClose] = useState(false);
  const [tabletInfo, setTabletInfo] = useState<{
    running: boolean;
    port: number;
    devices:[string,boolean][];fingerprint: string;
    lan_url: string;
    local_url: string;
  } | null>(null);
  const [tabletCopied, setTabletCopied] = useState(false);
  const tabletStateRef = useRef<string>("{}");

  const [siteContact,setSiteContact]=useState<SiteContact>({success:null,failed:false});
  const [lastSimSample,setLastSimSample]=useState<number|null>(null);
  useEffect(()=>{if(sim.connected)setLastSimSample(Date.now());},[sim]);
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


  useEffect(()=>{
    try{savePreferences(localStorage,{theme:regularTheme,autoStart,autoFile,audioEnabled,simProvider,discordRpcEnabled,sceneryFolder,alwaysOnTop,rememberKey});if(!rememberKey)saveConnection(localStorage,loadConnection(localStorage,brand.defaultApiBaseUrl,false));setPreferencesError(null);}
    catch{setPreferencesError("Preferences could not be saved on this PC. Check available storage before closing ACARS.");}
  },[regularTheme,autoStart,autoFile,audioEnabled,simProvider,discordRpcEnabled,sceneryFolder,alwaysOnTop,rememberKey,hoppieLogon]);
  useEffect(()=>{audioRef.current.enabled=audioEnabled;},[audioEnabled]);
  useEffect(()=>{
    if("__TAURI_INTERNALS__" in window){void import("@tauri-apps/api/core").then(async({invoke})=>{
      await invoke("set_always_on_top",{enabled:initialPreferences.alwaysOnTop});
    }).catch(()=>setError("Could not restore the saved window preferences."));}
    let cancelled=false;
    void (async()=>{
      const native="__TAURI_INTERNALS__" in window;
      const {invoke}=await import("@tauri-apps/api/core");
      const stored=native?await invoke<string>("secret_read",{name:"airline"}):"";
      const storedH=native?await invoke<string>("secret_read",{name:"hoppie"}):"";
      if(cancelled)return;
      const previous=stored?JSON.parse(stored):null;
      const key=initialConnection.rememberKey ? (previous?.url===initialConnection.apiBaseUrl?previous.key:initialConnection.apiKey) : "";
      if(native && initialConnection.apiKey && key)await invoke("secret_write",{name:"airline",value:JSON.stringify({url:initialConnection.apiBaseUrl,key})});
      if(native && !initialConnection.rememberKey)await invoke("secret_write",{name:"airline",value:""});
      const legacyH=localStorage.getItem("jgo_acars_hoppie_logon")||"";
      if(native && legacyH && !storedH)await invoke("secret_write",{name:"hoppie",value:legacyH});
      if(cancelled)return;
      localStorage.removeItem("jgo_acars_hoppie_logon");
      saveConnection(localStorage,{...initialConnection,rememberKey:false});
      setHoppieLogon(storedH||legacyH);setApiKey(key||"");setVaultReady(true);
      if(key)void connect(new JgoApiAdapter(initialConnection.apiBaseUrl,key),false,{...initialConnection,apiKey:key});
    })().catch(()=>{if(!cancelled)setPreferencesError("Could not restore saved credentials. Check Windows Credential Manager.");});
    return ()=>{cancelled=true;};
  },[]);

  async function connect(nextAdapter:BackendAdapter,demo=false,connection:AirlineConnection={apiBaseUrl,apiKey,rememberKey}):Promise<boolean>{
    setBusy(true);setError(null);
    try{
      const verify=async()=>{
        if(!demo && "__TAURI_INTERNALS__" in window)await (await import("@tauri-apps/api/core")).invoke("approve_airline",{base:connection.apiBaseUrl});
        const boot=await nextAdapter.bootstrap();
        const [ruleManifest,disp,saved]=await Promise.all([nextAdapter.getRules(),nextAdapter.getActiveDispatch(),loadInterruptedFlight()]);
        setSiteContact({success:Date.now(),failed:false});
        if(demo&&saved&&!saved.demo)throw new Error("Recover the saved flight before starting a demo.");
        if(!demo&&saved?.demo)throw new Error("Resume and finish the saved demo before connecting to the airline.");
        if(saved&&!demo){const mismatch=recoveryIdentity(saved,connection.apiBaseUrl,boot.pilot.id);if(mismatch)throw new Error(mismatch);}
        if(!demo&&saved?.api_base_url&&normalizeApiUrl(saved.api_base_url)!==normalizeApiUrl(connection.apiBaseUrl))throw new Error("Recover the saved flight using its original airline connection first.");
        return {boot,ruleManifest,disp,saved};
      };
      const {boot,ruleManifest,disp,saved}=await verify();
      if(!demo){
        if("__TAURI_INTERNALS__" in window)await (await import("@tauri-apps/api/core")).invoke("secret_write",{name:"airline",value:connection.rememberKey?JSON.stringify({url:connection.apiBaseUrl,key:connection.apiKey}):""});
        saveConnection(localStorage,{...connection,rememberKey:false});setApiBaseUrl(connection.apiBaseUrl);setApiKey(connection.apiKey);setRememberKey(connection.rememberKey);}
      setAdapter(nextAdapter);setIsDemoMode(demo);setBootstrap(boot);setRules(ruleManifest);setDispatch(disp.dispatch);setInterrupted(saved);setRecoverySession(saved);setShowRecovery(Boolean(saved));
      setSiteDispatchUrl(disp.site_dispatch_url||(!demo?connection.apiBaseUrl.replace(/\/api(\/v1\/acars)?\/?$/i,""):brand.defaultSiteUrl));
      if(!demo&&boot.airac.pack_url){void syncAiracPackIfNeeded(boot.airac.cycle,boot.airac.pack_url,connection.apiKey.trim(),connection.apiBaseUrl,boot.airac.pack_sha256,boot.airac.pack_size_bytes).then(pack=>{if(pack)setAiracAirports(pack.airports);});}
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
    return {summary_only:adapter instanceof JgoApiAdapter&&!adapter.supportsSafeRetry,pirep_id:pirepId,dispatch:selectedDispatch,phase:engine.phase,oooi:engine.oooi,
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
    if (!nextSnap.connected) engine.markDisconnected();
    if(!nextSnap.connected||pendingFinishRef.current){setSim(nextSnap);return;}
    // Nearby objects are local display data. Exclude them from the journal and engine.
    const {ground_contacts,...aircraft}=nextSnap;
    nextSnap=normalizeAircraftSnapshot(aircraft);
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


      if (engine.phase === "shutdown" && !engine.landingMetrics.stand) {
        void adapter.getNearestStand(dispatch.arrival.icao, nextSnap.lat, nextSnap.lon).then((st) => {
          if (st) {
            setDetectedStand(`${st.icao} · ${st.name}`);
            engine.landingMetrics.stand = st.name;
          }
        });
      }
      if (engine.phase === "shutdown" && autoFile) {
        void handleFinishFlight();
      }
    }

    setSim({...nextSnap,ground_contacts});
    setTrackCoords((prev) => [...prev.slice(-240), [nextSnap.lon, nextSnap.lat]]);
    setPhase(engine.phase);
    setOooi({ ...engine.oooi });
    setLiveScore(engine.getLiveScore());
    setRuleEvents([...engine.ruleEvents]);
    setDepSamples(engine.departureTrace.samples.length);
    setAppSamples(engine.approachTrace.samples.length);
    if(!pendingFinishRef.current && (phaseChanged||nowMs-lastCheckpointMsRef.current>=5000)) {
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

    let disposed=false, reading=false, failures=0;
    const poll = async () => {
      if(disposed||reading)return;
      reading=true;
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const snap = await invoke<SimSnapshot>("get_sim_snapshot", { provider: simProvider });
        if(disposed)return;
        failures=0;
        if (view === "active") {
          applySnapshotRef.current(snap);
        } else {
          const selected=matchAircraftProfile(snap.aircraft_title??"",snap.simulator.toLowerCase().includes("xplane")?"xplane":"msfs");
          setActiveProfileName(snap.connected?selected.meta.name:"Disconnected");
          setSim(snap.connected?normalizeAircraftSnapshot(snap,selected):snap);
          if (
            autoStart && !busy && !interrupted && !pendingFinishRef.current &&
            view === "idle" &&
            dispatch &&
            snap.connected &&
            (snap.pushback_active || snap.engines_running)
          ) {
            void handleStartFlight();
          }
        }
      } catch {
        if(!disposed&&++failures>=3){engineRef.current?.markDisconnected();setSim(old=>old.connected?{...old,connected:false}:old);}
      }finally{reading=false}
    };

    void poll();
    const id = window.setInterval(poll, view === "active" ? 250 : 1000);
    return () => { disposed=true;window.clearInterval(id); };
  }, [bootstrap, view, isDemoMode, activePirepId, simProvider, autoStart, busy, !!interrupted,dispatch?.flight_id]);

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


  // Share validated airport paths separately from the high-frequency telemetry feed.
  const [ground,setGround]=useState<Record<string,GroundLayout|null>>({});
  const [groundRetry,retryGround]=useState(0);
  const desktopNav="__TAURI_INTERNALS__" in window;
  const needGround=!!(desktopNav||showClearance||tabletInfo?.running);
  useEffect(()=>{const changed=()=>retryGround(n=>n+1);window.addEventListener("opensim:nav-source",changed);return()=>window.removeEventListener("opensim:nav-source",changed);},[]);
  const dep=dispatch?.departure.icao,arr=dispatch?.arrival.icao;
  useEffect(()=>{
    setGround({});
    if(!needGround||!dep||!arr||isDemoMode)return;
    if(!desktopNav&&!apiKey){setGround({[dep]:null,[arr]:null});return;}
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),20000);
    let disposed=false;
    for(const icao of new Set([dep,arr])){
      (desktopNav?desktopGround(icao,navSource(),sim.connected&&simProvider==="msfs"):fetchGroundLayout(apiBaseUrl,apiKey,icao,controller.signal)).catch(()=>null).then(layout=>{
        if(disposed)return;
        if(layout){layout.layers.aprons=[];layout.layers.helipads=[];}
        setGround(previous=>({...previous,[icao]:layout}));
      });
    }
    return ()=>{disposed=true;clearTimeout(timer);controller.abort();};
  },[needGround,dep,arr,apiBaseUrl,apiKey,isDemoMode,groundRetry,desktopNav,sim.connected,simProvider]);
  useEffect(()=>{
    if(!tabletInfo?.running)return;
    let cancelled=false;
    void import("@tauri-apps/api/core").then(({invoke})=>{
      if(!cancelled)return invoke("tablet_push_ground",{groundJson:JSON.stringify(ground)});
    }).catch(()=>{});
    return ()=>{cancelled=true;};
  },[tabletInfo?.running,ground]);

  const atisScope=JSON.stringify([apiBaseUrl,bootstrap?.pilot.id,dispatch?.flight_id,dispatch?.bid_id,dispatch?.callsign]);
  const atisReports=atisHistory.scope===atisScope?atisHistory.reports:[];
  const atisScopeRef=useRef(atisScope);
  atisScopeRef.current=atisScope;
  function reportLink(result:FlightFinishResponse){
    return debriefLink(apiBaseUrl,result.pirep_id,result.debrief_url);
  }
  const workspaceAccount=accountScope(apiBaseUrl,bootstrap?.pilot.id,isDemoMode);
  useEffect(()=>{
    let active=true;
    setArchiveReplay(null);setArchive([]);setArchiveWarning("");
    if(bootstrap&&!isDemoMode)void archiveIndex(workspaceAccount).then(ids=>{if(active)setArchive(ids)}).catch(()=>{if(active)setArchiveWarning("Local replays unavailable.")});
    return ()=>{active=false};
  },[workspaceAccount,!!bootstrap,isDemoMode]);
  async function replayArchived(id:string){
    try{
      const entry=await localReplay(workspaceAccount,id);
      if(!entry)throw Error();
      setArchiveReplay({account:workspaceAccount,entry});
    }catch{setArchiveWarning("This recording could not be opened. Your airline receipt is still available.")}
  }
  const workspaceFlight=flightScope(workspaceAccount,dispatch);
  const radio=useRadio(workspaceFlight,dispatch?.callsign?.trim().toUpperCase()??"",hoppieLogon,!!bootstrap&&!isDemoMode&&!!dispatch&&view!=="finished");
  const linkEnabled=useRef(false);linkEnabled.current=radio.enabled;
  const hoppieMessages=radio.rows.filter(m=>m.status==="received").slice(-15).reverse();
  const clearanceToken=useMemo(()=>workspaceFlight && tabletInfo?.running?crypto.randomUUID():'',[workspaceFlight,tabletInfo?.running]);
  useClearanceSync(workspaceFlight,clearanceToken,true);
  // Keep Tablet EFB live state synced over LAN when server is running
  const cabinRecord = engineRef.current?.cabin ?? (view==="finished" && completedSession?.dispatch.flight_id===dispatch?.flight_id ? completedSession?.recording?.cabin : undefined);
  tabletStateRef.current = JSON.stringify({
    cabinRecord,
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
    atisReports,
    trackCoords,
    departureMetrics: engineRef.current?.departureMetrics ?? null,
    landingMetrics: engineRef.current?.landingMetrics ?? null,
    airacCycle: bootstrap?.airac.cycle ?? null,
    isDemo: isDemoMode,
    pilotId: bootstrap?.pilot.id,
    clearanceToken,
    sampledAt: Date.now(),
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

  async function refreshDispatch(throwOnFailure = false,planned?:{flight:string;tail:number}) {
    if (!adapter) return;
    const identity=authIdentityRef.current;
    setBusy(true);
    setError(null);
    setDetectedStand(null);
    try {
      const disp = await adapter.getActiveDispatch();
      if(identity!==authIdentityRef.current)return;
      setSiteContact({success:Date.now(),failed:false});
      if(planned){
        const next=disp.dispatch;
        if(viewRef.current!=="idle"||!next||next.flight_id!==planned.flight||next.aircraft?.id!==planned.tail||!next.simbrief.ofp_id)
          throw Error("Dispatch changed. Refresh your flight.");
        setRevision(null);setShowRevision(false);setDispatch(next);
      }else receiveDispatch(disp.dispatch);
      if(view==='active')setBriefingNotice('Checked the saved briefing. Tracking is unchanged; only missing data for the same flight, bid and aircraft can be filled.');
    } catch (err) {
      if(identity!==authIdentityRef.current)return;
      setSiteContact(current=>({...current,failed:true}));
      setError(err instanceof Error ? err.message : "Could not refresh dispatch.");
      if (throwOnFailure) throw err;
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
    if(interrupted.summary_only!==undefined && interrupted.summary_only!==(adapter instanceof JgoApiAdapter&&!adapter.supportsSafeRetry)){
      setError("Reconnect to the original recording service before resuming.");return;
    }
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
    if (!(Date.now()-Date.parse(interrupted.saved_at??"")<15000)) engine.markDisconnected();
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
    if(pendingFinishRef.current&&recoverySession?.pending_finish_payload){await retryRecoveryUpload();return;}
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
    if(Boolean(session.demo)!==isDemoMode)throw new Error("Use the original recording mode.");
    if(session.summary_only!==undefined && session.summary_only!==(adapter instanceof JgoApiAdapter&&!adapter.supportsSafeRetry))
      throw Error("Reconnect using the original flight recording service before submitting.");
    const {result,receipts:nextReceipts}=await submitSavedRecording({session,account:accountScope(apiBaseUrl,bootstrap.pilot.id,isDemoMode),storage:localStorage,
      save:async saved=>{await saveFlightSnapshot(saved);setRecoverySession(saved);if(interrupted)setInterrupted(saved);},
      allowRetry:adapter instanceof JgoApiAdapter && adapter.supportsSafeRetry,
      send:(id,payload)=>adapter instanceof JgoApiAdapter?adapter.finishFlight(id,payload,setUploadStep):adapter.finishFlight(id,payload),clear:async()=>{
        if(!isDemoMode&&session.recording){
          try{
            await archiveRecording(workspaceAccount,session);
            setArchive(await archiveIndex(workspaceAccount));
            setArchiveWarning("");
          }catch{
            if(session.summary_only)throw Error("Report filed. Local replay storage failed. Free space and retry cleanup to preserve the detailed recording.");
            setArchiveWarning("Report received. Could not store the optional local replay. Check disk space.")
          }
        }
        await clearFlightJournal();
      }}).finally(()=>{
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

  const queuedSession=interrupted??recoverySession;
  const [retryPaused,setRetryPaused]=useState(false);
  const [retryAt,setRetryAt]=useState<number|null>(null);
  const retryAction=useRef(retryRecoveryUpload);
  retryAction.current=retryRecoveryUpload;
  useEffect(()=>{setRetryPaused(false)},[workspaceAccount,queuedSession?.pirep_id]);
  useEffect(()=>{
    setRetryAt(null);
    const queued=queuedSession;
    if(!queued||busy||retryPaused||isDemoMode||!bootstrap||!(adapter instanceof JgoApiAdapter)||!adapter.supportsSafeRetry||
      recoveryIdentity(queued,apiBaseUrl,bootstrap.pilot.id)||receipts.some(r=>r.pirep_id===queued.pirep_id))return;
    const delay=retryDelay(queued,Date.now());
    if(delay===null)return;
    const retry=()=>{if(navigator.onLine&&!submissionBusyRef.current)void retryAction.current()};
    const timer=window.setTimeout(retry,Math.max(1500,delay));
    setRetryAt(Date.now()+Math.max(1500,delay));
    window.addEventListener("online",retry);
    return ()=>{clearTimeout(timer);window.removeEventListener("online",retry)};
  },[queuedSession,busy,retryPaused,isDemoMode,bootstrap,adapter,apiBaseUrl,receipts]);
  async function handleCancelFlight() {
    if(submissionBusyRef.current||pendingFinishRef.current)return;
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
  function getSupportReport(){return supportPackage({version:brand.appVersion,provider:simProvider,sim,profileId:actionMonitorRef.current?.profile.meta.id??sim.aircraft_profile_id??'unknown',authenticated:!!bootstrap,connectionConfigured:!!apiBaseUrl,phase,pendingSubmission:!!(pendingFinishRef.current||interrupted?.pending_finish_payload),interrupted:!!interrupted,uploadStep,attempts:queuedSession?.submission?.attempts,departureSamples:depSamples,approachSamples:appSamples,events:diagnosticEventsRef.current,rules:ruleEvents,error,demo:isDemoMode});}
  useEffect(()=>{setReceipts([]);if(bootstrap)try{setReceipts(submissionReceipts(localStorage,workspaceAccount));}catch(err){setError(err instanceof Error?err.message:"Saved receipts could not be loaded.");}},[workspaceAccount,Boolean(bootstrap)]);
  const preflight = dispatch ? evaluatePreflightChecks(dispatch, sim, detectedStand, isDemoMode) : null;

  return (
    <div className="app-shell tablet-mode">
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
                ? `${bootstrap.pilot.pilot_id} · AIRAC ${bootstrap.airac.cycle}`
                : brand.airlineName}
            </div>
          </div>
        </div>

        {bootstrap && <div className="efb-header-flight" aria-label="Current flight status">
          <strong className="tabular" title={dispatch?`${dispatch.callsign} · ${dispatch.departure.icao} → ${dispatch.arrival.icao}`:'No flight selected'}>{dispatch?`${dispatch.callsign} · ${dispatch.departure.icao} → ${dispatch.arrival.icao}`:'No flight selected'}</strong>
          <span><span className={`sim-dot ${sim.connected?'connected':''}`} aria-hidden="true"/>{isDemoMode?'Demo session':view==='finished'?'Report filed':view==='active'?`${formatPhaseLabel(phase)} · ${!sim.connected?'Simulator offline':sim.is_paused?'Paused':'Tracking'}`:`Preflight · ${sim.connected?'Simulator connected':'Waiting for simulator'}`}</span>
        </div>}

        <div className="icon-row">
          <NightSwitch {...display}/>
          {bootstrap&&<button type="button" className={`icon-btn ${showRecovery?'active':''}`} aria-label="Flight recovery and upload receipts" aria-pressed={showRecovery} title="Flight recovery & receipts" onClick={()=>{setShowRecovery(v=>!v);setShowReplay(false);setShowRevision(false);setShowPacks(false);setShowClearance(false);setShowSettings(false);setShowApproach(false);}}><UploadCloud size={17}/></button>}
          {bootstrap&&dispatch&&(engineRef.current?.wholeFlightTrace.samples.length??0)>0&&<button type="button" className={`icon-btn ${showReplay?'active':''}`} aria-label="Recorded flight replay" aria-pressed={showReplay} title="Recorded flight replay" onClick={()=>{setShowRecovery(false);setShowReplay(v=>!v);setShowRevision(false);}}><History size={17}/></button>}
          {<button type="button" className={`icon-btn ${showPacks?'active':''}`} aria-label="Offline flight packs" aria-pressed={showPacks} title="Offline flight packs" onClick={()=>{setShowRecovery(false);setShowPacks(v=>!v);setShowReplay(false);setShowRevision(false);setShowClearance(false);setShowSettings(false);setShowApproach(false);}}><Archive size={17}/></button>}
          {bootstrap&&dispatch&&<button type="button" className={`icon-btn ${showClearance?'active':''}`} aria-label="ATC clearance card" aria-pressed={showClearance} title="ATC clearance card" onClick={()=>{setShowRecovery(false);setShowClearance(v=>!v);setShowReplay(false);setShowRevision(false);setShowPacks(false);setShowSettings(false);setShowApproach(false);}}><NotebookPen size={17}/></button>}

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
      {revision&&<div className="briefing-refresh-notice" role="status"><span>SimBrief revision received. The selected plan is unchanged.</span><button type="button" className="efb-pill-btn" onClick={()=>setShowRevision(true)}>Review changes</button><button type="button" className="efb-pill-btn" onClick={keepSelectedBriefing}>Keep selected plan</button></div>}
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
      {bootstrap&&dispatch&&<AtcClearanceCard ground={ground} retryGround={()=>retryGround(n=>n+1)} open={showClearance} key={workspaceFlight} scope={workspaceFlight}
        phase={view === "idle" ? "boarding" : phase} dispatch={dispatch} adapter={adapter}
        sim={sim} demo={isDemoMode} onClose={()=>setShowClearance(false)}/>}
      <SoftwareUpdateBanner updater={softwareUpdater} blocked={updateInstallBlocked({active:view==="active",starting:busy,interrupted:Boolean(interrupted),submissionPending:submissionState!=="idle"||Boolean(pendingFinishRef.current)})}/>

      <div className="app-content">
      {bootstrap&&showRecovery&&archiveReplay?.account===workspaceAccount?<LocalReplay summary review={{account:workspaceAccount,id:archiveReplay.entry.pirep_id,departure:archiveReplay.entry.departure_metrics,landing:archiveReplay.entry.landing_metrics,...(debriefLink(apiBaseUrl,archiveReplay.entry.pirep_id,"")?{website:()=>void openExternalUrl(debriefLink(apiBaseUrl,archiveReplay.entry.pirep_id,""))}:{})}} key={archiveReplay.entry.pirep_id} recording={archiveReplay.entry.recording??null} dispatch={archiveReplay.entry.dispatch} rules={archiveReplay.entry.rule_events} actions={archiveReplay.entry.monitor?.events??[]} theme={theme} demo={false} onClose={()=>setArchiveReplay(null)}/>:bootstrap&&showRecovery?<FlightRecovery uploadStep={uploadStep} diagnostics={<SupportExport getReport={getSupportReport}/>} archive={archive} warning={archiveWarning} onReplay={replayArchived} retryAt={retryAt} paused={retryPaused} togglePause={()=>setRetryPaused(v=>!v)} demo={isDemoMode} session={interrupted??recoverySession} receipts={receipts} tracking={view==='active'} busy={busy} error={error} onResume={()=>void handleResumeInterrupted()} onRetry={()=>void retryRecoveryUpload()} onOpenReceipt={receipt=>void openExternalUrl(reportLink(receipt.result))} onClose={()=>setShowRecovery(false)}/>:bootstrap&&showRevision&&revision?<BriefingRevision base={revision.base} incoming={revision.incoming} blocked={busy||!canAcceptRevision(dispatch,revision.base,revision.incoming,view==='active')} onAccept={acceptBriefingRevision} onKeep={keepSelectedBriefing}/>:bootstrap&&showReplay&&dispatch?<LocalReplay initialTime={replayAt} summary={replayAt==null&&(view==="finished"||phase==="shutdown")} review={{account:isDemoMode?undefined:workspaceAccount,id:completedSession?.pirep_id,departure:engineRef.current?.departureMetrics??completedSession?.departure_metrics,landing:engineRef.current?.landingMetrics??completedSession?.landing_metrics,website:view==="finished"&&finishResult&&!isDemoMode&&reportLink(finishResult)?()=>void openExternalUrl(reportLink(finishResult)):undefined}} recording={engineRef.current?.checkpointRecording()??completedSession?.recording??interrupted?.recording??null} dispatch={dispatch} rules={ruleEvents} actions={actionEvents} theme={theme} demo={isDemoMode} onClose={()=>setShowReplay(false)}/>:showApproach && dispatch ? <ApproachWorkspace phase={view==="active"?phase:undefined} key={workspaceFlight} dispatch={dispatch} sim={sim} reports={metars} demo={isDemoMode} onClose={()=>setShowApproach(false)}/> : showPacks ? <FlightPackPanel account={bootstrap?workspaceAccount:null} scope={workspaceFlight} dispatch={dispatch} metars={metars} airac={bootstrap?.airac.cycle??""} demo={isDemoMode} onClose={()=>setShowPacks(false)}/> : !bootstrap ? (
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
      ) : !showSettings && view !== "finished" ? (
        <PlanningProvider api={adapter instanceof JgoApiAdapter && adapter.supportsSafeRetry ? adapter : null} refresh={(flight,tail)=>refreshDispatch(true,{flight,tail})}>
        <TabletEfbView ground={ground}
          siteContact={siteContact}
          lastSimSample={lastSimSample}
          onReplayAt={time=>{setReplayAt(time);setShowReplay(true)}}
          onOpenReplay={()=>setShowReplay(true)}
          cabinRecord={cabinRecord}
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
          bookingApi={adapter instanceof JgoApiAdapter && adapter.supportsSafeRetry ? adapter : null}
          onBookingSuccess={() => refreshDispatch(true)}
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
          hoppieMessages={hoppieMessages} radio={radio}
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
            if(interrupted?.pending_finish_payload||submissionBusyRef.current)return;
            await clearFlightJournal();
            setInterrupted(null);setRecoverySession(null);
          }}
          onStartFlight={() => void handleStartFlight()}
          onFinishFlight={() => void handleFinishFlight()}
          onCancelFlight={() => void handleCancelFlight()}
          onRefreshMetars={loadMetarsForDispatch}
          atisReports={atisReports}
          onRequestDatis={async (icao,source) => {
            if(!radio.enabled || !dispatch || !adapter || isDemoMode)throw new Error('Connect a pilot and select a flight.');
            const network=source==='Auto'?await detectAtisNetwork(adapter):source;
            if(!linkEnabled.current||atisScopeRef.current!==atisScope)return;
            if(!hoppieLogon.trim())throw new Error(network+' · Enter your Hoppie logon in Preferences.');
            const text=await requestHoppieDatis(hoppieLogon,dispatch.callsign,icao,network);
            if(atisScopeRef.current!==atisScope)return;
            const report={icao,network,text,received:new Date().toISOString()};
            setAtisHistory(old=>({scope:atisScope,reports:[report,...(old.scope===atisScope?old.reports:[]).filter(r=>r.icao!==icao)].slice(0,2)}));
          }}
        />
        </PlanningProvider>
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
                  onClick={() => {display.setNight(false);setTheme(theme==="dark"?"light":"dark")}}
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
                  placeholder="Optional · select receiver in Comms"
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
                  <div className="tablet-pairing">
                    {tabletInfo.lan_url !== tabletInfo.local_url && (
                      <QRCodeSVG value={tabletInfo.lan_url} size={148} marginSize={4}
                        level="M" title="Scan to open the Tablet EFB" />
                    )}
                    <div className="stack">
                      <strong className="tabular">{tabletInfo.lan_url.split('#')[0]}</strong>
                      <small>Verify the tablet’s certificate SHA-256 fingerprint before pairing: {tabletInfo.fingerprint}</small>
                      <div className="row">{[false,true].map(edit=><button type="button" className="btn btn-secondary" key={String(edit)} onClick={async()=>{
                        try{const {invoke}=await import('@tauri-apps/api/core');setTabletInfo(await invoke<NonNullable<typeof tabletInfo>>('tablet_invite',{edit}));setTabletCopied(false);}
                        catch{setError('Could not create tablet invitation.');}
                      }}>{edit?'Invite clearance editor':'Invite viewer'}</button>)}</div>
                      <button type="button" className="btn btn-secondary" onClick={async()=>{const {invoke}=await import('@tauri-apps/api/core');setTabletInfo(await invoke<NonNullable<typeof tabletInfo>>('tablet_server_info'));}}>Refresh paired devices</button>
                      {tabletInfo.devices.map(([id,edit])=><button type="button" className="btn btn-secondary" key={id} onClick={async()=>{const {invoke}=await import('@tauri-apps/api/core');setTabletInfo(await invoke<NonNullable<typeof tabletInfo>>('tablet_revoke',{device:id}));}}>Revoke {edit?'editor':'viewer'} {id}</button>)}
                      <small>Each invitation pairs one device and expires after five minutes. Stop the server to revoke all devices.</small>
                      <span className="muted">
                        {tabletInfo.lan_url === tabletInfo.local_url
                          ? "Only this PC can connect. Connect to Wi-Fi or Ethernet and restart the tablet server."
                          : "Scan with your tablet’s camera on the same local network."}
                      </span>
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
                                devices:[string,boolean][];fingerprint: string;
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
                    </div>
                  </div>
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
                          devices:[string,boolean][];fingerprint: string;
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
 {id:"airports",label:"Airports & navigation",description:"Sync your installed scenery with the airline's airport catalogue.",content:<>
              <div className="field">
                <LocalDatabaseSettings/>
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

          {!showSettings && view === "finished" && finishResult && (
            <section className="card efb-receipt">
              <header className="workspace-page-heading"><h1>{isDemoMode ? "Demo flight complete." : "Flight recorded."}</h1><p>{isDemoMode ? "This was a simulation. No report was sent to the airline." : "Your report has been received by the airline."}</p></header>
              {dispatch && <div className="receipt-route"><strong>{dispatch.departure.icao}</strong><Plane size={24} aria-hidden="true"/><strong>{dispatch.arrival.icao}</strong></div>}
              <div className="status-row">
                <span className="badge ok">
                  <CheckCircle2 size={14} /> {isDemoMode ? "Demo report" : "PIREP Filed"}
                </span>
                <span className="tabular" style={{ fontWeight: 700 }}>
                  {!isDemoMode&&(finishResult.summary_only?"Summary filed · Replay on this PC":finishResult.recording_counts?"Recording counts verified":"Recording acknowledged · Counts unavailable")}
                  {finishResult.score!=null&&(isDemoMode?"Score ":" · Score ")}{finishResult.score!=null&&finishResult.score+" pts"}
                </span>
              </div>
              {lastLandingSummary && (
                <div className="metar-line tabular" style={{ fontWeight: 600 }}>
                  {lastLandingSummary}
                </div>
              )}
              <FlightCoaching input={coachingInput} demo={isDemoMode}/>
              <button type="button" className="btn btn-primary" onClick={()=>setShowReplay(true)}><History size={17}/>Review in ACARS</button>
              <div className="stack">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    void openExternalUrl(reportLink(finishResult));
                  }}
                >
                  Open airline report <ExternalLink size={15} />
                </button>
                <button type="button" className="btn btn-secondary" onClick={resetToDispatch}>
                  Back to Dispatch
                </button>
              </div>
            </section>
          )}
        </>
      )}
      </div>
      {!bootstrap && <footer className="app-statusbar"><span><span className={`sim-dot ${sim.connected ? "connected" : ""}`} aria-hidden="true" />{isDemoMode ? "Demo session" : view === "active" ? `Flight active · ${sim.connected ? formatPhaseLabel(phase) : "simulator offline"}` : sim.connected ? "Simulator connected" : "Waiting for simulator"}</span><span>{`v${brand.appVersion}`}</span></footer>}
    </div>
  );
}
