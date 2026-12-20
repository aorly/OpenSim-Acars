export type FlightPhase =
  | "boarding"
  | "pushback"
  | "taxi_out"
  | "takeoff"
  | "climb"
  | "cruise"
  | "descent"
  | "approach"
  | "go_around"
  | "landing"
  | "taxi_in"
  | "shutdown";

export interface OooiTimes {
  out_utc: string | null;
  off_utc: string | null;
  on_utc: string | null;
  in_utc: string | null;
}

export interface PilotProfile {
  id: number;
  pilot_id: string;
  name: string;
  rank: string | null;
  avatar_url: string | null;
}

export interface BootstrapResponse {
  pilot: PilotProfile;
  rules: {
    version: string;
    hash: string;
  };
  airac: {
    cycle: string;
    pack_url: string | null;
    pack_sha256: string | null;
    pack_size_bytes: number;
  };
  basemap: {
    version: string;
    pmtiles_url: string | null;
    pmtiles_sha256: string | null;
    carto_key?: string | null;
  };
  features: {
    discord_rpc_enabled: boolean;
    scenery_scanner_enabled: boolean;
    position_interval_sec: number;
  };
  navigraph?: {
    enabled: boolean;
    linked: boolean;
    connect_url: string;
  };
}

export interface RuleClause {
  metric: string;
  op: "lt" | "lte" | "gt" | "gte" | "eq" | "neq";
  value: number | boolean | string;
}

export interface RuleDefinition {
  id: string;
  name: string;
  enabled: boolean;
  phases: string[];
  condition: {
    all?: RuleClause[];
    any?: RuleClause[];
  };
  min_duration_sec?: number;
  cooldown_sec?: number;
  severity: "info" | "warning" | "penalty" | "reject";
  points: number;
}

export interface RuleManifest {
  version: string;
  hash?: string;
  base_score: number;
  rules: RuleDefinition[];
}

export interface RuleEvent {
  rule_id: string;
  rule_name: string;
  phase: FlightPhase;
  triggered_at: string;
  severity: RuleDefinition["severity"];
  points: number;
  context: Record<string, number | string | boolean>;
  evidence?: {
    manifest_version: string;
    manifest_hash?: string;
    condition: RuleDefinition["condition"];
    required_duration_sec: number;
    observed_duration_sec: number;
    observed_since: string;
    metrics: Record<string, {value: number | boolean | null; source: string}>;
  };
}

export interface RunwayEnd {
  ident: string;
  lat: number;
  lon: number;
  end_lat: number;
  end_lon: number;
}

export interface StandInfo {
  icao: string;
  name: string;
  distance_m: number;
  lat: number;
  lon: number;
  source: string;
}

export interface SimBriefLoadsheet {
  units: "kg" | "lbs";
  pax_count: number | null;
  cargo: number | null;
  payload: number | null;
  est_zfw: number | null;
  est_tow: number | null;
  est_ldw: number | null;
  fuel_block: number | null;
  fuel_trip: number | null;
  fuel_taxi: number | null;
  fuel_reserve: number | null;
  fuel_alternate: number | null;
  fuel_extra: number | null;
  fuel_takeoff: number | null;
  fuel_landing: number | null;
  cost_index: string | null;
  air_distance_nm: number | null;
  avg_wind_dir: number | null;
  avg_wind_spd: number | null;
  avg_temp_dev_c: number | null;
  std_utc: string | null;
  sta_utc: string | null;
  ete_min: number | null;
}

export interface SimBriefWeather {
  orig_metar: string | null;
  orig_taf: string | null;
  dest_metar: string | null;
  dest_taf: string | null;
  altn_metar: string | null;
  altn_taf: string | null;
}

export interface RouteWaypoint {
  ident: string;
  lat: number;
  lon: number;
  via?: string | null;
  is_sid_star?: boolean;
  altitude_ft?: number | null;
  mora_ft?: number | null;
  dist_nm?: number | null;
  wind_dir?: number | null;
  wind_spd?: number | null;
  oat_c?: number | null;
}

export interface CabinLayout {
  source:"subfleet";
  cargo_only:boolean;
  classes:{name:string;seats:number}[];
}
export interface ActiveDispatch {
  bid_id: number;
  flight_id: string;
  source: string;
  flight_number: string;
  callsign: string;
  aircraft: {
    cabin_layout?: CabinLayout|null;
    id: number;
    icao: string;
    registration: string;
    name: string;
  } | null;
  departure: {
    icao: string;
    name: string;
    lat: number | null;
    lon: number | null;
    elevation_ft: number;
    runways?: RunwayEnd[];
  };
  arrival: {
    icao: string;
    name: string;
    lat: number | null;
    lon: number | null;
    elevation_ft: number;
    runways?: RunwayEnd[];
  };
  alternate_icao: string | null;
  alternate?: {icao:string;lat:number;lon:number} | null;
  simbrief: {
    ofp_id: string | null;
    route: string | null;
    cruise_fl: number | null;
    planned_flight_time_min: number | null;
    departure_rwy?: string | null;
    arrival_rwy?: string | null;
    sid?: string | null;
    star?: string | null;
    v1_kt?: number | null;
    vr_kt?: number | null;
    v2_kt?: number | null;
    waypoints?: RouteWaypoint[];
    alternate_waypoints?: RouteWaypoint[];
    loadsheet?: SimBriefLoadsheet | null;
    weather?: SimBriefWeather | null;
    ofp_text?: string | null;
  };
  site_dispatch_url: string;
}

export interface SimSnapshot {
  wingspan_m?: number;
  ground_contacts?: [number,number][];
  connected: boolean;
  simulator: string;
  aircraft_title?: string;
  lat: number;
  lon: number;
  altitude_msl_ft: number;
  altitude_agl_ft: number;
  gs_kt: number;
  ias_kt: number;
  vs_fpm: number;
  heading_true: number;
  heading_magnetic?: number | null;
  pitch_deg: number;
  bank_deg: number;
  g_force: number;
  peak_g_force?: number;
  ride_g_range?: [number,number];
  fuel_kg: number;
  on_ground: boolean;
  parking_brake: boolean;
  engines_running: boolean;
  pushback_active?: boolean;
  velocity_body_z?: number;
  touchdown_vs_fpm?: number | null;
  landing_lights_on: boolean;
  seatbelts_on?: boolean;
  apu_on?: boolean;
  autopilot_on?: boolean;
  battery_on?: boolean;
  external_power_on?: boolean;
  beacon_lights_on?: boolean;
  nav_lights_on?: boolean;
  strobe_lights_on?: boolean;
  taxi_lights_on?: boolean;
  flaps_index?: number;
  flaps_pct?: number;
  gear_down?: boolean;
  spoilers_armed?: boolean;
  spoilers_pct?: number;
  autobrake_level?: number;
  reversers_engaged?: boolean;
  baro_std?: boolean;
  packs_on?: boolean;
  anti_ice_on?: boolean;
  wing_anti_ice_on?: boolean;
  altimeter_qnh_hpa?: number;
  wind_dir_deg?: number;
  wind_speed_kt?: number;
  sim_rate: number;
  is_paused: boolean;
  is_slew?: boolean;
  stall_warning?: boolean;
  overspeed_warning?: boolean;
  crash_flag?: boolean;
  com1_mhz?: number;
  com2_mhz?: number;
  nav1_mhz?: number;
  nav2_mhz?: number;
  squawk?: string;
  transponder_mode?: number;
  altitude_true_msl_ft?: number | null;
  altitude_indicated_ft?: number | null;
  engine1_n1_pct?: number | null;
  engine2_n1_pct?: number | null;
  reverser1_engaged?: boolean | null;
  reverser2_engaged?: boolean | null;
  lvar_status?: string;
  lvar_diagnostics?: {
    source: "opensim_read_only" | "mobiflight" | "none";
    companion_status: string;
    mobiflight_status: string;
    configured_count: number;
  } | null;
  aircraft_profile_id?: string;
  metric_availability?: Record<string, boolean>;
  metric_sources?: Record<string, string>;
  lvars?: Record<string, number>;
}

export interface AircraftActionEvent {
  feature: string;
  label: string;
  value: string;
  timestamp_utc: string;
}

export interface PositionPayload {
  timestamp: string;
  phase: FlightPhase;
  lat: number;
  lon: number;
  altitude_msl_ft: number;
  altitude_agl_ft: number;
  gs_kt: number;
  ias_kt: number;
  vs_fpm: number;
  heading_true: number;
  heading_magnetic?: number | null;
  fuel_kg: number;
  distance_flown_nm: number;
  distance_remaining_nm: number | null;
  com1_mhz?: number;
  squawk?: string;
  transponder_mode?: number;
  sim_rate: number;
  is_paused: boolean;
}

export interface DepartureMetrics {
  runway?: string | null;
  stand?: string | null;
  block_off_fuel_kg?: number | null;
  pushback_fuel_kg?: number | null;
  pushback_qnh_hpa?: number | null;
  metar_qnh_hpa?: number | null;
  qnh_match?: boolean | null;
  takeoff_wind_dir_deg?: number | null;
  takeoff_wind_kt?: number | null;
  planned_vr_kt?: number | null;
  rotation_ias_kt?: number | null;
  rotation_delta_kt?: number | null;
  liftoff_ias_kt: number | null;
  liftoff_pitch_deg: number | null;
}

export interface RunwayTouchEvent {
  landing_number: number;
  touch_number: number;
  timestamp_utc: string;
  vs_fpm: number;
  g_force: number;
  ias_kt: number;
  runway?: string | null;
}

export interface LandingMetrics {
  runway?: string | null;
  stand?: string | null;
  distance_from_threshold_m?: number | null;
  centerline_offset_m?: number | null;
  arrival_distance_nm?: number | null;
  landed_at_destination?: boolean | null;
  touchdown_fuel_kg?: number | null;
  block_on_fuel_kg?: number | null;
  touchdown_vs_fpm: number | null;
  touchdown_g_force: number | null;
  touchdown_ias_kt: number | null;
  touchdown_pitch_deg: number | null;
  touchdown_bank_deg: number | null;
  bounce_count: number;
  touch_count: number;
  landing_count: number;
  go_around_count: number;
  touches?: RunwayTouchEvent[];
  stabilized_1000ft: boolean | null;
  stabilized_500ft: boolean | null;
}

export type TraceSample = Array<number | null>;
export interface RecordingCheckpoint {
  missedAt?:number[];
  approachStarts?:number[];
  cabin?:import("../engine/flightEngine").CabinRecord;
  schema: 2;
  departure: PhaseTraceSegment;
  approach_landing: PhaseTraceSegment;
  whole_flight?: PhaseTraceSegment;
  lvar_events: Array<{timestamp_utc: string; values: Record<string, number | null>}>;
  lvar_previous: Record<string, number>;
  quality: Record<string, unknown>;
  cooldowns: Array<[string, number]>;
  unexpected_fuel_added_kg: number;
  engine_state?: {previous:SimSnapshot|null;max_altitude:number;min_approach:number|null;climbed_after_landing:boolean;touchdown_ms:number|null};
}

export interface PhaseTraceSegment {
  sample_hz: number;
  started_at: string | null;
  samples: TraceSample[];
}

export interface SceneryScanResult {
  simulator: string;
  scan_hash: string;
  scanned_at: string;
  airports: Array<{ icao: string; tier: "addon" | "official" }>;
}

export interface FlightFinishResponse {
  pirep_id: string;
  state: number;
  score: number|null;
  trace_stored: boolean;
  summary_only?:boolean;
  recording_counts?: Record<'departure'|'approach_landing'|'whole_flight'|'lvar_events',number>|null;
  debrief_url: string;
}

export interface PersistedFlightSession {
  summary_only?:boolean;
  pirep_id: string;
  dispatch: ActiveDispatch;
  phase: FlightPhase;
  oooi: OooiTimes;
  started_at: string;
  initial_fuel_kg: number;
  distance_flown_nm: number;
  rule_events: RuleEvent[];
  departure_metrics: DepartureMetrics;
  landing_metrics: LandingMetrics;
  recording?: RecordingCheckpoint;
  monitor?: {events: AircraftActionEvent[]; previous: Array<[string,string]>};
  pending_finish_payload?: Record<string, unknown>;
  api_base_url?: string;
  pilot_id?: string | number;
  demo?: boolean;
  saved_at?: string;
  submission?: {attempts: number; last_attempt_at: string; last_error?: string; retryable?: boolean};
}
