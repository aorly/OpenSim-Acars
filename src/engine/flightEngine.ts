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
  "alt_true_msl_ft","alt_indicated_ft","fuel_kg","wind_dir_deg","wind_speed_kt","altimeter_qnh_hpa","flaps_index","flaps_pct","gear_down","spoilers_armed","spoilers_pct","autobrake_level","reversers_engaged","reverser1_engaged","reverser2_engaged","baro_std","autopilot_on","seatbelts_on","apu_on","battery_on","external_power_on","packs_on","anti_ice_on","wing_anti_ice_on","engine1_n1_pct","engine2_n1_pct","sim_rate","is_paused"];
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

export class FlightEngine {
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
  private prevSnapshot: SimSnapshot | null = null;
  private depStartMs: number | null = null;
  private appStartMs: number | null = null;
  private touchdownMs: number | null = null;
  private turbWindow: Array<{ t: number; g: number }> = [];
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
      this.depStartMs=this.departureTrace.started_at?Date.parse(this.departureTrace.started_at):null;
      this.appStartMs=this.approachTrace.started_at?Date.parse(this.approachTrace.started_at):null;
      this.lvarEvents=state.recording.lvar_events;this.lvarPrevious=state.recording.lvar_previous;
      this.recordingQuality=state.recording.quality;this.ruleLastTriggered=new Map(state.recording.cooldowns);
      this.unexpectedFuelAddedKg=state.recording.unexpected_fuel_added_kg;
      this.rolloutEnded=Boolean(this.recordingQuality.rollout_ended);
      if(state.recording.engine_state) {
        const saved=state.recording.engine_state;this.prevSnapshot=saved.previous;this.maxAltitudeMslFt=saved.max_altitude;
        this.minApproachAglFt=saved.min_approach??Infinity;this.climbedAfterLanding=saved.climbed_after_landing;this.touchdownMs=saved.touchdown_ms;
      }
    }
  }

  public checkpointRecording(): RecordingCheckpoint {
    return {schema:2,departure:this.departureTrace,approach_landing:this.approachTrace,whole_flight:this.wholeFlightTrace,
      lvar_events:this.lvarEvents,lvar_previous:this.lvarPrevious,quality:{...this.recordingQuality,rollout_ended:this.rolloutEnded},cooldowns:[...this.ruleLastTriggered],unexpected_fuel_added_kg:this.unexpectedFuelAddedKg,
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
      if (nextPhase === "go_around") {
        this.landingMetrics.go_around_count += 1;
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
    if (this.phase === "approach" && !snap.on_ground) {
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
    if (!snap.on_ground && Math.abs(snap.bank_deg) < 18) {
      this.turbWindow.push({ t: nowMs, g: snap.g_force });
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
        this.turbulenceActive = spread >= 0.35 || maxDev >= 0.22;
      }
    } else {
      this.turbulenceActive = false;
      this.turbWindow = [];
    }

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
    if(this.wholeFlightTrace.samples.length<12000&&(lastWhole==null||wholeElapsed-lastWhole>=5000))this.wholeFlightTrace.samples.push(toTraceSample(wholeElapsed,snap));

    // Adaptive high-detail recording: Departure (takeoff -> 2,500 ft AGL)
    if (
      (this.phase === "takeoff" || (this.phase === "climb" && snap.altitude_agl_ft <= 2500)) &&
      this.departureTrace.samples.length < 3600
    ) {
      if (this.depStartMs === null) {
        this.depStartMs = nowMs;
        this.departureTrace.started_at = nowIso;
      }
      this.departureTrace.samples.push(toTraceSample(nowMs - this.depStartMs, snap));
    }

    // Adaptive high-detail recording: Approach & Landing (2,500 ft AGL -> rollout < 30 kt)
    if (
      (this.phase === "approach" || this.phase === "landing" || (this.phase==="taxi_in"&&!this.rolloutEnded)) &&
      this.approachTrace.samples.length < 7200
    ) {
      if (this.appStartMs === null) {
        this.appStartMs = nowMs;
        this.approachTrace.started_at = nowIso;
      }
      this.approachTrace.samples.push(toTraceSample(nowMs - this.appStartMs, snap));
    }

    if(this.phase==="taxi_in"&&snap.on_ground&&snap.gs_kt<5)this.rolloutEnded=true;
    const newEvents = this.evaluateRules(snap, nowMs, nowIso);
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

  private evaluateRules(snap: SimSnapshot, nowMs: number, nowIso: string): RuleEvent[] {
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

    for(const [key,available] of Object.entries(snap.metric_availability??{})) if(!available)delete metrics[key];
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
            const known=snap.metric_availability?.[key]!==false&&(typeof recorded==="number"&&Number.isFinite(recorded)||typeof recorded==="boolean");
            return [key,{value:known?recorded:null,source:known?(snap.metric_sources?.[key]??(derivedKey?"Derived by ACARS":"Simulator reading")):"Not recorded; evaluator fallback"}];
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

function toTraceSample(tMs: number, s: SimSnapshot): TraceSample {
  const fields:Record<string,string>={alt_agl_ft:"altitude_agl_ft",pitch:"pitch_deg",bank:"bank_deg",hdg:"heading_true",alt_true_msl_ft:"altitude_true_msl_ft",alt_indicated_ft:"altitude_indicated_ft"};
  const record=s as unknown as Record<string,unknown>;
  return TRACE_COLUMNS.map(key=>{
    if(key==="t_ms")return tMs;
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
