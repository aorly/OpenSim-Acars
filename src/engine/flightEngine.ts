import type {
  AircraftActionEvent,
  RecordingCheckpoint,
  DepartureMetrics,
  FlightPhase,
  LandingMetrics,
  OooiTimes,
  PhaseTraceSegment,
  RuleClause,
  RuleDefinition,
  RuleEvent,
  RuleManifest,
  RunwayEnd,
  SimSnapshot,
  TraceSample,
} from "../types/acars";

export const TRACE_COLUMNS=["t_ms","lat","lon","alt_agl_ft","ias_kt","gs_kt","vs_fpm","pitch","bank","hdg","g_force","on_ground",
  "alt_true_msl_ft","alt_indicated_ft","fuel_kg","wind_dir_deg","wind_speed_kt","altimeter_qnh_hpa","flaps_index","flaps_pct","gear_down","spoilers_armed","spoilers_pct","autobrake_level","reversers_engaged","reverser1_engaged","reverser2_engaged","baro_std","autopilot_on","seatbelts_on","apu_on","battery_on","external_power_on","packs_on","anti_ice_on","wing_anti_ice_on","engine1_n1_pct","engine2_n1_pct","sim_rate","is_paused","turbulence_active"];
const EARTH_RADIUS_NM = 3440.065;

export function haversineNm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_NM * Math.asin(Math.sqrt(a));
}

export interface CabinRecord {
  air: number; serving:boolean;
  off: number;
  signKnown: number;
  rough: number;
  rideKnown: number;
  rideEpisode?: boolean;
  rideState?: "bumpy"|"monitoring"|"calm"|"unknown";
  calmMs?: number;
  service: number;
  boarded: number | null;
  exited: number | null;
  events: { at: number; text: string }[];
}
export function emptyCabin(): CabinRecord {
  return { air:0, serving:false, off:0, signKnown:0, rough:0, rideKnown:0, service:0, boarded:null, exited:null, events:[] };
}
export function cabinReading(s:SimSnapshot, turbulence:boolean|null, phase:FlightPhase, now:number, quiet=turbulence===false) {
  const valid=s.connected && !s.is_paused && !s.is_slew;
  const sign=valid && s.metric_availability?.seatbelts_on!==false && typeof s.seatbelts_on==="boolean" ? s.seatbelts_on : null;
  const airborne=valid && s.on_ground===false && s.metric_availability?.on_ground!==false;
  return {now, phase, valid, airborne, sign, quiet:quiet&&turbulence===false, turbulence:airborne?turbulence:null};
}
type Reading=ReturnType<typeof cabinReading>;
export function advanceCabin(c:CabinRecord, prev:Reading|null, r:Reading, s:SimSnapshot) {
  c.serving=false;
  const elapsed=prev?r.now-prev.now:0;
  const continuous=!!prev?.valid&&prev.airborne&&r.airborne&&elapsed>0&&elapsed<=3000;
  // Delay cabin announcements only. Never count the settling period as rough air or score it.
  if(!continuous || !prev?.quiet || !r.quiet)c.calmMs=0;
  if(r.turbulence===null)c.rideState="unknown";
  if(r.valid&&s.on_ground===true&&s.metric_availability?.on_ground!==false)c.rideEpisode=false;
  if(!r.valid)return;
  const note=(text:string)=>{c.events.push({at:r.now,text});if(c.events.length>60)c.events.shift()};
  const counters=[["boarded","BOARDING"],["exited","DEBOARDING"]] as const;
  if(s.on_ground && s.metric_availability?.on_ground!==false && s.lvar_status==="ready") for(const [key,action] of counters){
    if(key==="boarded"?r.phase!=="boarding":r.phase!=="shutdown"&&r.phase!=="taxi_in")continue;
    const value=s.lvars?.["FSDT_GSX_NUMPASSENGERS_"+action+"_TOTAL"];
    if(value!=null && Number.isInteger(value) && value>=0 && value<=1000) {
      if(value>0 && !c[key])note(key==="boarded"?"Boarding underway":"Deboarding underway");
      c[key]=value;
    }
  }
  if(r.turbulence===true){
    if(!c.rideEpisode)note("Bumpy air detected");
    c.rideEpisode=true;
    c.rideState="bumpy";
  }else if(r.turbulence===false){
    if(c.rideEpisode && continuous && prev?.quiet && r.quiet){
      c.calmMs=(c.calmMs??0)+elapsed;
      if(c.calmMs>=30000){
        note("Ride settled · 30 seconds of calmer air");
        c.rideEpisode=false;
        c.calmMs=0;
      }
    }
    c.rideState=c.rideEpisode?"monitoring":"calm";
  }
  if(!prev?.valid || elapsed<=0 || elapsed>3000)return;
  if(prev.phase!==r.phase){
    const announcement:Partial<Record<FlightPhase,string>>={pushback:"Pushback · prepare for departure",takeoff:"Cabin crew, seats for takeoff",climb:"Airborne",cruise:"Cruise altitude",descent:"Prepare the cabin for arrival",go_around:"Another approach ahead",landing:"Touchdown",shutdown:"Arrival at stand"};
    const text=announcement[r.phase];if(text)note(text);
  }
  if(r.sign!==null && prev.sign!==r.sign)note(r.sign?"Seatbelt sign on":"Seatbelt sign off");
  if(!r.airborne||!prev.airborne)return;
  c.air+=elapsed;
  if(prev.sign!==null && r.sign!==null){c.signKnown+=elapsed;if(!prev.sign)c.off+=elapsed}
  if(prev.turbulence!==null && r.turbulence!==null){c.rideKnown+=elapsed;if(prev.turbulence)c.rough+=elapsed}
  if(!c.rideEpisode&&prev.phase==="cruise"&&r.phase==="cruise"&&prev.sign===false&&r.sign===false&&prev.turbulence===false&&r.turbulence===false){
    c.serving=true;
    if(!c.service)note("Simulated service started");
    if(c.service<1200000 && c.service+elapsed>=1200000)note("Simulated service completed");
    c.service=Math.min(c.service+elapsed,1200000);
  }
}

export class FlightEngine {
  public cabin=emptyCabin();
  private missedAt:number[]=[];
  private approachStarts:number[]=[];
  private cabinPrev:Reading|null=null;
  public phase: FlightPhase = "boarding";
  public oooi: OooiTimes = { out_utc: null, off_utc: null, on_utc: null, in_utc: null };
  public distanceFlownNm = 0;
  public initialFuelKg: number | null = null;
  public ruleEvents: RuleEvent[] = [];
  public milestones: AircraftActionEvent[] = [];
  private passed10kClimb = false;
  private passed10kDescent = false;

  public departureMetrics: DepartureMetrics = {
    liftoff_ias_kt: null,
    liftoff_pitch_deg: null,
  };

  public landingMetrics: LandingMetrics = {
    touchdown_vs_fpm: null,
    touchdown_g_force: null,
    touchdown_ias_kt: null,
    touchdown_pitch_deg: null,
    touchdown_bank_deg: null,
    bounce_count: 0,
    touch_count: 0,
    landing_count: 0,
    go_around_count: 0,
    touches: [],
    stabilized_1000ft: null,
    stabilized_500ft: null,
  };

  public departureTrace: PhaseTraceSegment = { sample_hz: 4, started_at: null, samples: [] };
  public approachTrace: PhaseTraceSegment = { sample_hz: 4, started_at: null, samples: [] };

  public wholeFlightTrace: PhaseTraceSegment = {sample_hz:.2,started_at:null,samples:[]};
  private lvarEvents: RecordingCheckpoint["lvar_events"]=[];
  private lvarPrevious: Record<string,number>={};
  public recordingQuality: Record<string,unknown>={};
  private rolloutEnded=false;
  private maxAltitudeMslFt = 0;
  private hasBeenAirborne = false;
  private minApproachAglFt = Infinity;
  private climbedAfterLanding = false;
  markDisconnected() {
    this.cabinPrev=null;this.cabin.serving=false;this.cabin.calmMs=0;this.cabin.rideState="unknown";this.turbWindow=[];
    this.prevSnapshot = null;
    this.ruleViolationSince.clear();
  }

  private prevSnapshot: SimSnapshot | null = null;
  private depStartMs: number | null = null;
  private appStartMs: number | null = null;
  private touchdownMs: number | null = null;
  private turbWindow: Array<{ t: number; g: number; low:number; high:number }> = [];
  public turbulenceActive = false;
  private ruleViolationSince = new Map<string, number>();
  private ruleLastTriggered = new Map<string, number>();

  private readonly plannedCruiseFl: number | null;
  private readonly rulesManifest: RuleManifest;
  private readonly arrivalRunways: RunwayEnd[];
  private readonly arrivalCoords: { lat: number; lon: number } | null;
  public metarQnhHpa: number | null = null;
  public plannedVrKt: number | null = null;
  public unexpectedFuelAddedKg = 0;

  constructor(
    plannedCruiseFl: number | null,
    rulesManifest: RuleManifest,
    arrivalRunways: RunwayEnd[] = [],
    arrivalCoords: { lat: number; lon: number } | null = null,
    plannedVrKt: number | null = null,
  ) {
    this.plannedCruiseFl = plannedCruiseFl;
    this.rulesManifest = rulesManifest;
    this.arrivalRunways = arrivalRunways;
    this.arrivalCoords = arrivalCoords;
    this.plannedVrKt = plannedVrKt;
    if (plannedVrKt !== null) {
      this.departureMetrics.planned_vr_kt = plannedVrKt;
    }
  }

  public restore(state: {
    phase: FlightPhase;
    oooi: OooiTimes;
    initialFuelKg: number;
    distanceFlownNm: number;
    ruleEvents: RuleEvent[];
    departureMetrics: DepartureMetrics;
    landingMetrics: LandingMetrics;
    recording?: RecordingCheckpoint;
  }) {
    this.phase = state.phase;
    this.oooi = { ...state.oooi };
    this.initialFuelKg = state.initialFuelKg;
    this.distanceFlownNm = state.distanceFlownNm;
    this.ruleEvents = [...state.ruleEvents];
    this.departureMetrics = { ...state.departureMetrics };
    this.landingMetrics = { ...state.landingMetrics };
    this.hasBeenAirborne = Boolean(state.oooi.off_utc);
    if(state.recording?.schema===2) {
      this.departureTrace=state.recording.departure;this.approachTrace=state.recording.approach_landing;
      this.wholeFlightTrace=state.recording.whole_flight??this.wholeFlightTrace;
      for (const segment of [this.departureTrace,this.approachTrace,this.wholeFlightTrace]) {
        for (const sample of segment.samples) if (sample.length === TRACE_COLUMNS.length-1) sample.push(null);
      }
      this.depStartMs=this.departureTrace.started_at?Date.parse(this.departureTrace.started_at):null;
      this.appStartMs=this.approachTrace.started_at?Date.parse(this.approachTrace.started_at):null;
      this.lvarEvents=state.recording.lvar_events;this.lvarPrevious=state.recording.lvar_previous;
      this.recordingQuality=state.recording.quality;this.ruleLastTriggered=new Map(state.recording.cooldowns);
      this.unexpectedFuelAddedKg=state.recording.unexpected_fuel_added_kg;
      this.rolloutEnded=Boolean(this.recordingQuality.rollout_ended);
      this.approachStarts=[...(state.recording.approachStarts??[])];
      this.missedAt=[...(state.recording.missedAt??[])];
      if(state.recording.cabin)this.cabin={...state.recording.cabin,events:[...state.recording.cabin.events],serving:false};
      if(state.recording.engine_state) {
        const saved=state.recording.engine_state;this.prevSnapshot=saved.previous;this.maxAltitudeMslFt=saved.max_altitude;
        this.minApproachAglFt=saved.min_approach??Infinity;this.climbedAfterLanding=saved.climbed_after_landing;this.touchdownMs=saved.touchdown_ms;
      }
    }
  }

  public checkpointRecording(): RecordingCheckpoint {
    return {schema:2,departure:this.departureTrace,approach_landing:this.approachTrace,whole_flight:this.wholeFlightTrace,
      lvar_events:this.lvarEvents,lvar_previous:this.lvarPrevious,quality:{...this.recordingQuality,rollout_ended:this.rolloutEnded},cooldowns:[...this.ruleLastTriggered],unexpected_fuel_added_kg:this.unexpectedFuelAddedKg,
      approachStarts:[...this.approachStarts],missedAt:[...this.missedAt],cabin:{...this.cabin,events:[...this.cabin.events]},
      engine_state:{previous:this.prevSnapshot,max_altitude:this.maxAltitudeMslFt,min_approach:Number.isFinite(this.minApproachAglFt)?this.minApproachAglFt:null,climbed_after_landing:this.climbedAfterLanding,touchdown_ms:this.touchdownMs}};
  }

  public getLiveScore(): number {
    let score = 0;
    for (const ev of this.ruleEvents) {
      score += ev.points;
    }
    return score;
  }

  public tick(snap: SimSnapshot, nowMs = Date.now()): { phaseChanged: boolean; newEvents: RuleEvent[] } {
    if (this.initialFuelKg === null || this.phase === "boarding") {
      // Allow GSX/gate refueling on the stand without skewing fuel burn or triggering refuel alerts
      this.initialFuelKg = snap.fuel_kg;
      this.departureMetrics.block_off_fuel_kg = round1(snap.fuel_kg);
    } else if (this.prevSnapshot) {
      const deltaKg = snap.fuel_kg - this.prevSnapshot.fuel_kg;
      if (deltaKg > 25) {
        this.unexpectedFuelAddedKg = round1(this.unexpectedFuelAddedKg + deltaKg);
      }
    }

    if (this.prevSnapshot) {
      const segNm = haversineNm(this.prevSnapshot.lat, this.prevSnapshot.lon, snap.lat, snap.lon);
      if (segNm < 20) {
        this.distanceFlownNm += segNm;
      }
    }

    if (snap.altitude_msl_ft > this.maxAltitudeMslFt) {
      this.maxAltitudeMslFt = snap.altitude_msl_ft;
    }
    if (!snap.on_ground && snap.altitude_agl_ft > 50) {
      this.hasBeenAirborne = true;
    }

    if (this.phase === "approach" && !snap.on_ground && snap.altitude_agl_ft < this.minApproachAglFt) {
      this.minApproachAglFt = snap.altitude_agl_ft;
    }
    if (this.landingMetrics.landing_count > 0 && !snap.on_ground && snap.altitude_agl_ft > 300) {
      this.climbedAfterLanding = true;
    }

    const prevPhase = this.phase;
    const nextPhase = this.computeNextPhase(snap);
    const nowIso = new Date(nowMs).toISOString();
    const phaseChanged = nextPhase !== prevPhase;

    if (phaseChanged) {
      this.phase = nextPhase;
      if(nextPhase==="approach")this.approachStarts.push(nowMs);
      if (nextPhase === "go_around") {
        this.landingMetrics.go_around_count += 1;
        this.missedAt.push(nowMs);
        this.minApproachAglFt = Infinity;
        this.landingMetrics.stabilized_1000ft = null;
        this.landingMetrics.stabilized_500ft = null;
      }
      if (nextPhase === "cruise") {
        const fl = Math.round(snap.altitude_msl_ft / 100);
        const w =
          snap.wind_dir_deg != null && snap.wind_speed_kt != null
            ? ` · Wind ${String(Math.round(((snap.wind_dir_deg % 360) + 360) % 360)).padStart(3, "0")}°/${Math.round(snap.wind_speed_kt)} kt`
            : "";
        this.milestones.push({
          feature: "Milestone",
          label: "Top of Climb",
          value: `Reached FL${fl} · GS ${Math.round(snap.gs_kt)} kt${w} · Fuel ${Math.round(snap.fuel_kg)} kg`,
          timestamp_utc: nowIso,
        });
      }
      if (nextPhase === "descent") {
        const fl = Math.round(snap.altitude_msl_ft / 100);
        const rem = this.arrivalCoords
          ? ` · ${Math.round(haversineNm(snap.lat, snap.lon, this.arrivalCoords.lat, this.arrivalCoords.lon))} NM to DEST`
          : "";
        this.milestones.push({
          feature: "Milestone",
          label: "Top of Descent",
          value: `Leaving FL${fl}${rem} · Fuel ${Math.round(snap.fuel_kg)} kg`,
          timestamp_utc: nowIso,
        });
      }
      if (nextPhase === "approach") {
        this.minApproachAglFt = snap.altitude_agl_ft;
      }
      if ((nextPhase === "pushback" || nextPhase === "taxi_out") && !this.oooi.out_utc) {
        this.oooi.out_utc = nowIso;
        this.departureMetrics.pushback_fuel_kg = round1(snap.fuel_kg);
        this.departureMetrics.block_off_fuel_kg = round1(snap.fuel_kg);
        if (typeof snap.altimeter_qnh_hpa === "number" && snap.altimeter_qnh_hpa > 800) {
          const setQnh = Math.round(snap.altimeter_qnh_hpa);
          this.departureMetrics.pushback_qnh_hpa = setQnh;
          if (this.metarQnhHpa !== null) {
            this.departureMetrics.metar_qnh_hpa = this.metarQnhHpa;
            this.departureMetrics.qnh_match = Math.abs(setQnh - this.metarQnhHpa) <= 2;
          }
        }
      }
      if ((nextPhase === "takeoff" || nextPhase === "climb") && !this.oooi.off_utc && !snap.on_ground) {
        this.oooi.off_utc = nowIso;
      }
      if ((nextPhase === "landing" || nextPhase === "taxi_in") && !this.oooi.on_utc && this.hasBeenAirborne && snap.on_ground) {
        this.oooi.on_utc = nowIso;
      }
      if (nextPhase === "shutdown" && !this.oooi.in_utc) {
        this.oooi.in_utc = nowIso;
        this.landingMetrics.block_on_fuel_kg = round1(snap.fuel_kg);
        if (this.arrivalCoords) {
          const distNm = round1(
            haversineNm(snap.lat, snap.lon, this.arrivalCoords.lat, this.arrivalCoords.lon),
          );
          this.landingMetrics.arrival_distance_nm = distNm;
          this.landingMetrics.landed_at_destination = distNm <= 5.0;
        }
      }
    }

    // Rotation speed capture (pitch crosses >= 3.0 deg during takeoff roll)
    if (
      this.phase === "takeoff" &&
      this.departureMetrics.rotation_ias_kt === null &&
      snap.ias_kt >= 80 &&
      snap.pitch_deg >= 3.0
    ) {
      this.departureMetrics.rotation_ias_kt = round1(snap.ias_kt);
      const aircraftVr = snap.lvars?.["A32NX_AIRLINER_VR_SPEED"];
      const vr = typeof aircraftVr === "number" && aircraftVr > 60 ? Math.round(aircraftVr) : null;
      if (vr !== null) {
        this.departureMetrics.planned_vr_kt = vr;
        this.departureMetrics.rotation_delta_kt = round1(snap.ias_kt - vr);
      }
    }

    // Liftoff & takeoff wind capture
    if (this.prevSnapshot?.on_ground && !snap.on_ground && this.departureMetrics.liftoff_ias_kt === null) {
      this.departureMetrics.liftoff_ias_kt = round1(snap.ias_kt);
      this.departureMetrics.liftoff_pitch_deg = round1(snap.pitch_deg);
      if (typeof snap.wind_dir_deg === "number") {
        this.departureMetrics.takeoff_wind_dir_deg = Math.round(((snap.wind_dir_deg % 360) + 360) % 360);
      }
      if (typeof snap.wind_speed_kt === "number") {
        this.departureMetrics.takeoff_wind_kt = round1(snap.wind_speed_kt);
      }
      if (!this.oooi.off_utc) {
        this.oooi.off_utc = nowIso;
      }
    }

    // Passing 10,000 ft MSL milestones (climb & descent)
    if (!this.passed10kClimb && this.phase === "climb" && snap.altitude_msl_ft >= 10000) {
      this.passed10kClimb = true;
      this.milestones.push({
        feature: "Milestone",
        label: "Passing 10,000 ft (Climb)",
        value: `${Math.round(snap.ias_kt)} kt IAS · +${Math.round(snap.vs_fpm)} fpm · Fuel ${Math.round(snap.fuel_kg)} kg`,
        timestamp_utc: nowIso,
      });
    }
    if (
      this.passed10kClimb &&
      !this.passed10kDescent &&
      (this.phase === "descent" || this.phase === "approach") &&
      snap.altitude_msl_ft <= 10000
    ) {
      this.passed10kDescent = true;
      this.milestones.push({
        feature: "Milestone",
        label: "Passing 10,000 ft (Descent)",
        value: `${Math.round(snap.ias_kt)} kt IAS · ${Math.round(snap.vs_fpm)} fpm · Fuel ${Math.round(snap.fuel_kg)} kg`,
        timestamp_utc: nowIso,
      });
    }

    // Stabilized approach gates (1000 ft & 500 ft AGL)
    if (this.phase === "approach" && snap.on_ground===false && !snap.is_paused && !snap.is_slew &&
        snap.metric_availability?.on_ground!==false &&
        (["altitude_agl_ft","vs_fpm","bank_deg","ias_kt"] as const).every(k=>Number.isFinite(snap[k])&&snap.metric_availability?.[k]!==false)) {
      if (this.landingMetrics.stabilized_1000ft === null && snap.altitude_agl_ft <= 1000 && snap.altitude_agl_ft > 600) {
        const ok = snap.vs_fpm > -1200 && Math.abs(snap.bank_deg) < 15;
        this.landingMetrics.stabilized_1000ft = ok;
        this.milestones.push({
          feature: "Milestone",
          label: "1,000 ft AGL Gate",
          value: `${ok ? "STABILIZED" : "UNSTABLE"} · ${Math.round(snap.ias_kt)} kt · ${Math.round(snap.vs_fpm)} fpm`,
          timestamp_utc: nowIso,
        });
      }
      if (this.landingMetrics.stabilized_500ft === null && snap.altitude_agl_ft <= 500 && snap.altitude_agl_ft > 150) {
        const ok = snap.vs_fpm > -1000 && Math.abs(snap.bank_deg) < 10;
        this.landingMetrics.stabilized_500ft = ok;
        this.milestones.push({
          feature: "Milestone",
          label: "500 ft AGL Gate",
          value: `${ok ? "STABILIZED" : "UNSTABLE"} · ${Math.round(snap.ias_kt)} kt · ${Math.round(snap.vs_fpm)} fpm`,
          timestamp_utc: nowIso,
        });
      }
    }

    // Touchdown, multiple landings, bounces & peak G-force capture (includes 2s gear-compression window)
    const framePeakG = Math.max(snap.g_force, snap.peak_g_force ?? snap.g_force);
    if (this.hasBeenAirborne && this.prevSnapshot && !this.prevSnapshot.on_ground && snap.on_ground) {
      const isNewLandingAttempt = this.landingMetrics.landing_count === 0 || this.climbedAfterLanding;
      const rawTdVs =
        typeof snap.touchdown_vs_fpm === "number" && Math.abs(snap.touchdown_vs_fpm) > 1
          ? -Math.abs(snap.touchdown_vs_fpm)
          : this.prevSnapshot.vs_fpm;
      const tdVs = round1(rawTdVs);
      const tdG = round2(Math.max(framePeakG, this.prevSnapshot.g_force));
      const rwyMatch = matchRunwayGeometry(snap.lat, snap.lon, snap.heading_true, this.arrivalRunways);

      if (isNewLandingAttempt) {
        this.landingMetrics.landing_count += 1;
        this.climbedAfterLanding = false;
        this.landingMetrics.touch_count += 1;
        this.landingMetrics.touchdown_vs_fpm = tdVs;
        this.landingMetrics.touchdown_g_force = tdG;
        this.landingMetrics.touchdown_ias_kt = round1(snap.ias_kt);
        this.landingMetrics.touchdown_pitch_deg = round1(snap.pitch_deg);
        this.landingMetrics.touchdown_bank_deg = round1(snap.bank_deg);
        this.landingMetrics.touchdown_fuel_kg = round1(snap.fuel_kg);
        this.touchdownMs = nowMs;
        if (this.arrivalCoords) {
          const distNm = round1(
            haversineNm(snap.lat, snap.lon, this.arrivalCoords.lat, this.arrivalCoords.lon),
          );
          this.landingMetrics.arrival_distance_nm = distNm;
          this.landingMetrics.landed_at_destination = distNm <= 5.0;
        }
        if (rwyMatch) {
          this.landingMetrics.runway = rwyMatch.ident;
          this.landingMetrics.distance_from_threshold_m = rwyMatch.alongTrackM;
          this.landingMetrics.centerline_offset_m = rwyMatch.crossTrackM;
        }
        this.oooi.on_utc = nowIso;
      } else {
        this.landingMetrics.touch_count += 1;
        this.landingMetrics.bounce_count += 1;
        this.landingMetrics.touchdown_g_force = round2(
          Math.max(this.landingMetrics.touchdown_g_force ?? 1.0, tdG),
        );
      }

      if (!this.landingMetrics.touches) {
        this.landingMetrics.touches = [];
      }
      this.landingMetrics.touches.push({
        landing_number: this.landingMetrics.landing_count,
        touch_number: this.landingMetrics.touch_count,
        timestamp_utc: nowIso,
        vs_fpm: tdVs,
        g_force: tdG,
        ias_kt: round1(snap.ias_kt),
        runway: rwyMatch?.ident ?? this.landingMetrics.runway ?? null,
      });
    } else if (this.touchdownMs !== null && nowMs - this.touchdownMs <= 2000 && snap.on_ground) {
      const nextPeak = round2(Math.max(this.landingMetrics.touchdown_g_force ?? 1.0, framePeakG));
      this.landingMetrics.touchdown_g_force = nextPeak;
      const touches = this.landingMetrics.touches;
      if (touches && touches.length > 0) {
        touches[touches.length - 1].g_force = round2(Math.max(touches[touches.length - 1].g_force, nextPeak));
      }
    }

    // Airborne turbulence detection (5-second rolling G-force spread, ignoring steep turns)
    let recordedTurbulence: boolean | null = null;
    let quiet=false;
    const lastG=this.turbWindow.at(-1)?.t;
    if(lastG!=null&&(nowMs<=lastG||nowMs-lastG>3000))this.turbWindow=[];
    this.turbulenceActive = false;
    if (snap.connected && snap.on_ground===false && snap.metric_availability?.on_ground!==false && !snap.is_paused && !snap.is_slew && Number.isFinite(snap.g_force) && Math.abs(snap.bank_deg) < 18 &&
        snap.metric_availability?.g_force !== false && snap.metric_availability?.bank_deg !== false) {
      const [lo,hi]=snap.ride_g_range??[snap.g_force,snap.g_force];
      const low=Number.isFinite(lo)?Math.min(lo,snap.g_force):snap.g_force;
      const high=Number.isFinite(hi)?Math.max(hi,snap.g_force):snap.g_force;
      this.turbWindow.push({ t: nowMs, g: snap.g_force,low,high });
      const cutoff = nowMs - 5000;
      while (this.turbWindow.length > 0 && this.turbWindow[0].t < cutoff) {
        this.turbWindow.shift();
      }
      if (this.turbWindow.length >= 4) {
        let minG = Infinity;
        let maxG = -Infinity;
        for (const pt of this.turbWindow) {
          if (pt.g < minG) minG = pt.g;
          if (pt.g > maxG) maxG = pt.g;
        }
        const spread = maxG - minG;
        const maxDev = Math.max(Math.abs(maxG - 1.0), Math.abs(minG - 1.0));
        recordedTurbulence = this.turbulenceActive = spread >= 0.35 || maxDev >= 0.22;
        // Cabin motion uses repeated oscillations and within-poll peaks. Keep the existing
        // sampled thresholds above for airline rules so this estimate cannot create penalties.
        let turns=0, bursts=0, direction=0, extreme=this.turbWindow[0].g;
        let floor=minG,ceiling=maxG;
        for(const pt of this.turbWindow){
          floor=Math.min(floor,pt.low);
          ceiling=Math.max(ceiling,pt.high);
          if(pt.high-pt.low>=0.055)bursts++;
          if(direction>=0 && pt.g<=extreme-0.045){
            if(direction)turns++;
            direction=-1;extreme=pt.g;
          }else if(direction<=0 && pt.g>=extreme+0.045){
            if(direction)turns++;
            direction=1;extreme=pt.g;
          }else if(direction!==0){
            extreme=direction>0?Math.max(extreme,pt.g):Math.min(extreme,pt.g);
          }
        }
        const motion=ceiling-floor;
        const repeated=turns>=3 || bursts>=3;
        recordedTurbulence=this.turbulenceActive || motion>=0.35 || ceiling>=1.22 || floor<=0.78 ||
          (repeated && motion>=0.07);
        quiet=!recordedTurbulence && motion<0.12 && maxDev<0.10 && turns<2 && bursts<2;
      }
    } else {
      this.turbulenceActive = false;
      this.turbWindow = [];
    }

    const reading=cabinReading(snap,recordedTurbulence,this.phase,nowMs,quiet);
    advanceCabin(this.cabin,this.cabinPrev,reading,snap);
    this.cabinPrev=reading;
    this.recordingQuality={...this.recordingQuality,profile_id:snap.aircraft_profile_id??null,lvar_status:snap.lvar_status??"unavailable",
      metric_sources:snap.metric_sources??{},metric_availability:snap.metric_availability??{},capture_interval_target_ms:250};
    const changes:Record<string,number|null>={};
    for(const [name,value] of Object.entries(snap.lvars??{})) if(Number.isFinite(value)&&this.lvarPrevious[name]!==value)changes[name]=value;
    for(const name of Object.keys(this.lvarPrevious))if(!(name in (snap.lvars??{})))changes[name]=null;
    if(Object.keys(changes).length) {
      if(this.lvarEvents.length<4000)this.lvarEvents.push({timestamp_utc:nowIso,values:changes});
      else this.recordingQuality.lvar_event_limit_reached=true;
      this.lvarPrevious={...snap.lvars};
    }
    if(this.wholeFlightTrace.samples.length>=12000)this.recordingQuality.whole_flight_limit_reached=true;
    if(this.departureTrace.samples.length>=3600)this.recordingQuality.departure_limit_reached=true;
    if(this.approachTrace.samples.length>=7200)this.recordingQuality.approach_limit_reached=true;
    if(!this.wholeFlightTrace.started_at)this.wholeFlightTrace.started_at=nowIso;
    const wholeElapsed=nowMs-Date.parse(this.wholeFlightTrace.started_at);
    const lastWhole=this.wholeFlightTrace.samples.at(-1)?.[0];
    if(this.wholeFlightTrace.samples.length<12000&&(lastWhole==null||wholeElapsed-lastWhole>=5000))this.wholeFlightTrace.samples.push(toTraceSample(wholeElapsed,snap, recordedTurbulence));

    // Adaptive high-detail recording: Departure (takeoff -> 2,500 ft AGL)
    if (["cruise","descent","approach","go_around","landing","taxi_in"].includes(this.phase) ||
        (this.phase==="climb" && snap.altitude_agl_ft>2500)) this.recordingQuality.departure_closed=true;
    if (
      (this.phase === "takeoff" || (this.phase === "climb" && snap.altitude_agl_ft <= 2500)) &&
      !this.recordingQuality.departure_closed && this.appStartMs===null &&
      this.departureTrace.samples.length < 3600
    ) {
      if (this.depStartMs === null) {
        this.depStartMs = nowMs;
        this.departureTrace.started_at = nowIso;
      }
      this.departureTrace.samples.push(toTraceSample(nowMs - this.depStartMs, snap, recordedTurbulence));
    }

    // Adaptive high-detail recording: Approach & Landing (2,500 ft AGL -> rollout < 30 kt)
    if (
      (this.phase === "approach" || this.phase === "go_around" || this.phase === "landing" || (this.phase==="taxi_in"&&!this.rolloutEnded)) &&
      this.approachTrace.samples.length < 7200
    ) {
      if (this.appStartMs === null) {
        this.appStartMs = nowMs;
        this.approachTrace.started_at = nowIso;
      }
      this.approachTrace.samples.push(toTraceSample(nowMs - this.appStartMs, snap, recordedTurbulence));
    }

    if(this.phase==="taxi_in"&&snap.on_ground&&snap.gs_kt<5)this.rolloutEnded=true;
    const newEvents = this.evaluateRules(snap, nowMs, nowIso,recordedTurbulence);
    this.prevSnapshot = snap;

    return { phaseChanged, newEvents };
  }

  public buildFinishPayload(pilotComment = "") {
    const fuelUsed =
      this.initialFuelKg !== null && this.prevSnapshot
        ? Math.max(0, round1(this.initialFuelKg - this.prevSnapshot.fuel_kg))
        : 0;

    const blockSec = diffSec(this.oooi.out_utc, this.oooi.in_utc);
    const flightSec = diffSec(this.oooi.off_utc, this.oooi.on_utc);

    return {
      oooi: this.oooi,
      summary: {
        block_time_sec: blockSec,
        flight_time_sec: flightSec,
        distance_nm: round1(this.distanceFlownNm),
        fuel_used_kg: fuelUsed,
        pilot_comment: pilotComment,
      },
      departure_metrics: this.departureMetrics,
      landing_metrics: this.landingMetrics,
      rule_events: this.ruleEvents,
      phase_traces: {
        recording_schema:2,
        columns:TRACE_COLUMNS,
        quality:this.recordingQuality,
        lvar_events:this.lvarEvents,
        departure: measuredSegment(this.departureTrace),
        approach_landing: measuredSegment(this.approachTrace),
        whole_flight: measuredSegment(this.wholeFlightTrace),
      },
    };
  }

  private computeNextPhase(snap: SimSnapshot): FlightPhase {
    const cruiseAltFt = (this.plannedCruiseFl ?? 180) * 100;
    const isPushingBack =
      Boolean(snap.pushback_active) || (snap.on_ground && (snap.velocity_body_z ?? 0) < -0.5);

    // Any touchdown after being airborne enters landing immediately (including short circuits)
    if (
      this.hasBeenAirborne &&
      snap.on_ground &&
      (this.phase === "takeoff" ||
        this.phase === "climb" ||
        this.phase === "cruise" ||
        this.phase === "descent" ||
        this.phase === "approach")
    ) {
      return "landing";
    }

    switch (this.phase) {
      case "boarding":
        if (isPushingBack) {
          return "pushback";
        }
        if (snap.gs_kt > 3.0 && (snap.velocity_body_z ?? 0) > 1.0) {
          return "taxi_out";
        }
        if (!snap.parking_brake && snap.gs_kt > 1.5) {
          return snap.engines_running ? "taxi_out" : "pushback";
        }
        return "boarding";
      case "pushback":
        if (isPushingBack) {
          return "pushback";
        }
        if (snap.gs_kt > 3.5 && (snap.velocity_body_z ?? 0) > 1.0) {
          return "taxi_out";
        }
        return snap.engines_running && snap.gs_kt > 4 && (snap.velocity_body_z ?? 0) >= 0
          ? "taxi_out"
          : "pushback";
      case "taxi_out":
        return !snap.on_ground || snap.gs_kt > 45 ? "takeoff" : "taxi_out";
      case "takeoff":
        return !snap.on_ground && snap.altitude_agl_ft > 400 ? "climb" : "takeoff";
      case "climb":
        if (snap.altitude_msl_ft >= cruiseAltFt - 1000 && Math.abs(snap.vs_fpm) < 300) return "cruise";
        if (snap.vs_fpm < -400 && snap.altitude_agl_ft <= 2500) return "approach";
        if (snap.vs_fpm < -500 && this.maxAltitudeMslFt > 3000) return "descent";
        return "climb";
      case "cruise":
        return snap.vs_fpm < -400 && snap.altitude_msl_ft < this.maxAltitudeMslFt - 500 ? "descent" : "cruise";
      case "descent":
        return snap.altitude_agl_ft <= 2500 ? "approach" : "descent";
      case "approach":
        if (snap.on_ground) return "landing";
        if (
          this.minApproachAglFt < 1500 &&
          snap.vs_fpm > 500 &&
          snap.altitude_agl_ft > this.minApproachAglFt + 300
        ) {
          return "go_around";
        }
        return "approach";
      case "go_around":
        if (snap.altitude_agl_ft > 1500) return "climb";
        if (snap.vs_fpm < -300 && snap.altitude_agl_ft <= 2500) return "approach";
        return "go_around";
      case "landing":
        if (!snap.on_ground && snap.altitude_agl_ft > 300 && snap.vs_fpm > 400) {
          return "go_around";
        }
        return snap.on_ground && snap.gs_kt < 30 ? "taxi_in" : "landing";
      case "taxi_in":
        // Do not require native BRAKE PARKING POSITION SimVar: custom airliners (Fenix, PMDG)
        // and GSX chocks often leave the default SimVar false even when parked at the gate.
        return snap.on_ground && snap.gs_kt < 1.0 && !snap.engines_running
          ? "shutdown"
          : "taxi_in";
      case "shutdown":
        return "shutdown";
    }
  }

  private evaluateRules(snap: SimSnapshot, nowMs: number, nowIso: string,recordedTurbulence:boolean|null): RuleEvent[] {
    const fuelDelta = this.prevSnapshot ? snap.fuel_kg - this.prevSnapshot.fuel_kg : 0;
    const metrics: Record<string, number | boolean> = {
      altitude_msl_ft: snap.altitude_msl_ft,
      altitude_agl_ft: snap.altitude_agl_ft,
      ias_kt: snap.ias_kt,
      gs_kt: snap.gs_kt,
      vs_fpm: snap.vs_fpm,
      pitch_deg: snap.pitch_deg,
      bank_deg: snap.bank_deg,
      abs_bank_deg: Math.abs(snap.bank_deg),
      g_force: snap.g_force,
      peak_g_force: snap.peak_g_force ?? snap.g_force,
      on_ground: snap.on_ground,
      parking_brake: snap.parking_brake,
      engines_running: snap.engines_running,
      pushback_active: Boolean(snap.pushback_active),
      apu_on: Boolean(snap.apu_on),
      autopilot_on: Boolean(snap.autopilot_on),
      flaps_index: snap.flaps_index ?? 0,
      flaps_pct: snap.flaps_pct ?? 0,
      gear_down: Boolean(snap.gear_down),
      spoilers_armed: Boolean(snap.spoilers_armed),
      spoilers_pct: snap.spoilers_pct ?? 0,
      autobrake_level: snap.autobrake_level ?? 0,
      reversers_engaged: Boolean(snap.reversers_engaged),
      baro_std: Boolean(snap.baro_std),
      landing_lights_on: snap.landing_lights_on,
      beacon_lights_on: Boolean(snap.beacon_lights_on),
      strobe_lights_on: Boolean(snap.strobe_lights_on),
      taxi_lights_on: Boolean(snap.taxi_lights_on),
      nav_lights_on: Boolean(snap.nav_lights_on),
      seatbelts_on: Boolean(snap.seatbelts_on),
      turbulence_active: this.turbulenceActive,
      tailstrike: snap.on_ground && snap.pitch_deg > 11.0,
      stall_warning: Boolean(snap.stall_warning),
      overspeed_warning: Boolean(snap.overspeed_warning),
      crash_flag: Boolean(snap.crash_flag),
      is_slew: Boolean(snap.is_slew),
      is_paused: snap.is_paused,
      sim_rate: snap.sim_rate,
      fuel_kg: snap.fuel_kg,
      fuel_delta_kg: this.phase === "boarding" ? 0 : fuelDelta,
      unexpected_fuel_added_kg: this.unexpectedFuelAddedKg,
      altimeter_qnh_hpa: snap.altimeter_qnh_hpa ?? 1013,
      wind_speed_kt: snap.wind_speed_kt ?? 0,
      com1_mhz: snap.com1_mhz ?? 0,
      com2_mhz: snap.com2_mhz ?? 0,
      nav1_mhz: snap.nav1_mhz ?? 0,
      nav2_mhz: snap.nav2_mhz ?? 0,
      transponder_mode: snap.transponder_mode ?? 0,
      arrival_distance_nm: this.landingMetrics.arrival_distance_nm ?? 0,
      landed_at_destination: this.landingMetrics.landed_at_destination ?? true,
      touchdown_vs_fpm: this.landingMetrics.touchdown_vs_fpm ?? 0,
      touchdown_g_force: this.landingMetrics.touchdown_g_force ?? 1.0,
      bounce_count: this.landingMetrics.bounce_count,
      go_around_count: this.landingMetrics.go_around_count,
    };

    // A missing switch is neither OFF nor ON. Exclude unsupported direct and derived values.
    const raw=snap as unknown as Record<string,unknown>;
    const known=(key:string)=>snap.metric_availability?.[key]!==false &&
      (typeof raw[key]==="boolean" || Number.isFinite(raw[key]));
    const derivedAvailable:Record<string,boolean>={
      abs_bank_deg:known("bank_deg"),tailstrike:known("on_ground")&&known("pitch_deg"),
      turbulence_active:recordedTurbulence!==null,
      fuel_delta_kg:known("fuel_kg")&&!!this.prevSnapshot&&this.prevSnapshot.metric_availability?.fuel_kg!==false&&Number.isFinite(this.prevSnapshot.fuel_kg),
      unexpected_fuel_added_kg:known("fuel_kg"),
      arrival_distance_nm:this.landingMetrics.arrival_distance_nm!=null,
      landed_at_destination:this.landingMetrics.landed_at_destination!=null,
      touchdown_vs_fpm:this.landingMetrics.touchdown_vs_fpm!=null,
      touchdown_g_force:this.landingMetrics.touchdown_g_force!=null,
      bounce_count:true,go_around_count:true
    };
    for(const key of Object.keys(metrics))if(!(derivedAvailable[key]??known(key))||snap.metric_availability?.[key]===false)delete metrics[key];
    const emitted: RuleEvent[] = [];

    for (const rule of this.rulesManifest.rules) {
      if (!rule.enabled) continue;
      if (rule.phases.length > 0 && !rule.phases.includes(this.phase)) {
        this.ruleViolationSince.delete(rule.id);
        continue;
      }

      const matched = matchRule(rule, metrics);
      if (!matched) {
        this.ruleViolationSince.delete(rule.id);
        continue;
      }

      const firstSeen = this.ruleViolationSince.get(rule.id) ?? nowMs;
      if (!this.ruleViolationSince.has(rule.id)) {
        this.ruleViolationSince.set(rule.id, nowMs);
      }

      const minDurMs = (rule.min_duration_sec ?? 0) * 1000;
      if (nowMs - firstSeen < minDurMs) continue;

      const cooldownMs = (rule.cooldown_sec ?? 60) * 1000;
      const lastTrig = this.ruleLastTriggered.get(rule.id) ?? 0;
      if (lastTrig > 0 && nowMs - lastTrig < cooldownMs) continue;

      this.ruleLastTriggered.set(rule.id, nowMs);
      const ev: RuleEvent = {
        rule_id: rule.id,
        rule_name: rule.name,
        phase: this.phase,
        triggered_at: nowIso,
        severity: rule.severity,
        points: rule.points,
        context: {
          altitude_msl_ft: Math.round(snap.altitude_msl_ft),
          ias_kt: Math.round(snap.ias_kt),
        },
        evidence: {
          manifest_version: this.rulesManifest.version,
          manifest_hash: this.rulesManifest.hash,
          condition: JSON.parse(JSON.stringify(rule.condition)),
          required_duration_sec: rule.min_duration_sec ?? 0,
          observed_duration_sec: Math.max(0, (nowMs - firstSeen) / 1000),
          observed_since: new Date(firstSeen).toISOString(),
          metrics: Object.fromEntries((rule.condition.all?.length ? rule.condition.all : rule.condition.any ?? []).map(clause => {
            const key=clause.metric;
            const derived:Record<string,number|boolean|null>={abs_bank_deg:Math.abs(snap.bank_deg),turbulence_active:this.turbulenceActive,tailstrike:snap.on_ground&&snap.pitch_deg>11,
              fuel_delta_kg:this.phase==="boarding"?0:fuelDelta,unexpected_fuel_added_kg:this.unexpectedFuelAddedKg,
              arrival_distance_nm:this.landingMetrics.arrival_distance_nm??null,landed_at_destination:this.landingMetrics.landed_at_destination??null,
              touchdown_vs_fpm:this.landingMetrics.touchdown_vs_fpm,touchdown_g_force:this.landingMetrics.touchdown_g_force,
              bounce_count:this.landingMetrics.bounce_count,go_around_count:this.landingMetrics.go_around_count};
            const derivedKey=key in derived;
            const recorded=derivedKey?derived[key]:(snap as unknown as Record<string,unknown>)[key];
            const known=key in metrics&&snap.metric_availability?.[key]!==false&&(typeof recorded==="number"&&Number.isFinite(recorded)||typeof recorded==="boolean");
            return [key,{value:known?recorded:null,source:known?(snap.metric_sources?.[key]??(derivedKey?"Derived by ACARS":"Simulator reading")):"Not recorded"}];
          })),
        },
      };
      this.ruleEvents.push(ev);
      emitted.push(ev);
    }

    return emitted;
  }
}

function matchRule(rule: RuleDefinition, metrics: Record<string, number | boolean>): boolean {
  if (rule.condition.all && rule.condition.all.length > 0) {
    return rule.condition.all.every((c) => evalClause(c, metrics));
  }
  if (rule.condition.any && rule.condition.any.length > 0) {
    return rule.condition.any.some((c) => evalClause(c, metrics));
  }
  return false;
}

function evalClause(clause: RuleClause, metrics: Record<string, number | boolean>): boolean {
  const actual = metrics[clause.metric];
  if (actual === undefined) return false;
  switch (clause.op) {
    case "lt":
      return Number(actual) < Number(clause.value);
    case "lte":
      return Number(actual) <= Number(clause.value);
    case "gt":
      return Number(actual) > Number(clause.value);
    case "gte":
      return Number(actual) >= Number(clause.value);
    case "eq":
      return actual === clause.value;
    case "neq":
      return actual !== clause.value;
  }
}

function toTraceSample(tMs: number, s: SimSnapshot, turbulence: boolean | null): TraceSample {
  const fields:Record<string,string>={alt_agl_ft:"altitude_agl_ft",pitch:"pitch_deg",bank:"bank_deg",hdg:"heading_true",alt_true_msl_ft:"altitude_true_msl_ft",alt_indicated_ft:"altitude_indicated_ft"};
  const record=s as unknown as Record<string,unknown>;
  return TRACE_COLUMNS.map(key=>{
    if(key==="t_ms")return tMs;
    if(key==="turbulence_active")return turbulence===null?null:Number(turbulence);
    const source=fields[key]??key,value=record[source];
    if(s.metric_availability?.[source]===false)return null;
    if(typeof value==="boolean")return value?1:0;
    if(typeof value!=="number"||!Number.isFinite(value))return null;
    return key==="lat"||key==="lon"?Math.round(value*1e7)/1e7:Math.round(value*100)/100;
  });
}
function measuredSegment(segment:PhaseTraceSegment): PhaseTraceSegment {
  const gaps=segment.samples.slice(1).map((s,i)=>(s[0]??0)-(segment.samples[i][0]??0)).filter(n=>n>0).sort((a,b)=>a-b);
  return {...segment,sample_hz:gaps.length?Math.round(1000/gaps[Math.floor(gaps.length/2)]*100)/100:0};
}

function diffSec(startIso: string | null, endIso: string | null): number {
  if (!startIso || !endIso) return 0;
  return Math.max(0, Math.round((Date.parse(endIso) - Date.parse(startIso)) / 1000));
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;
const round5 = (n: number) => Math.round(n * 100000) / 100000;

function matchRunwayGeometry(
  lat: number,
  lon: number,
  headingTrue: number,
  runways: RunwayEnd[],
): { ident: string; alongTrackM: number; crossTrackM: number } | null {
  if (!runways || runways.length === 0) return null;
  let best: { ident: string; alongTrackM: number; crossTrackM: number; score: number } | null = null;

  for (const rw of runways) {
    const cosLat = Math.cos((rw.lat * Math.PI) / 180);
    const mPerDegLat = 111320;
    const mPerDegLon = 111320 * cosLat;

    const rx = (rw.end_lon - rw.lon) * mPerDegLon;
    const ry = (rw.end_lat - rw.lat) * mPerDegLat;
    const rLen = Math.hypot(rx, ry);
    if (rLen < 100) continue;

    const rHdg = ((Math.atan2(rx, ry) * 180) / Math.PI + 360) % 360;
    let hdgDiff = Math.abs(rHdg - ((headingTrue + 360) % 360));
    if (hdgDiff > 180) hdgDiff = 360 - hdgDiff;
    if (hdgDiff > 45) continue;

    const px = (lon - rw.lon) * mPerDegLon;
    const py = (lat - rw.lat) * mPerDegLat;
    const ux = rx / rLen;
    const uy = ry / rLen;

    const along = px * ux + py * uy;
    const cross = Math.abs(px * -uy + py * ux);

    if (along < -200 || along > rLen + 200 || cross > 150) continue;
    const score = cross + hdgDiff * 2;
    if (!best || score < best.score) {
      best = {
        ident: rw.ident,
        alongTrackM: Math.round(along),
        crossTrackM: round1(cross),
        score,
      };
    }
  }

  return best ? { ident: best.ident, alongTrackM: best.alongTrackM, crossTrackM: best.crossTrackM } : null;
}
