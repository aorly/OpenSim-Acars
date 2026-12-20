#[cfg(target_os = "windows")]
pub mod mobiflight;
#[cfg(target_os = "windows")]
pub mod read_only_lvars;
pub mod simconnect;
pub mod xplane;

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LvarDiagnostics {
    pub source: String,
    pub companion_status: String,
    pub mobiflight_status: String,
    pub configured_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimSnapshot {
    pub connected: bool,
    pub simulator: String,
    pub aircraft_title: String,
    pub lat: f64,
    pub lon: f64,
    pub altitude_msl_ft: f64,
    pub altitude_agl_ft: f64,
    pub gs_kt: f64,
    pub ias_kt: f64,
    pub vs_fpm: f64,
    pub heading_true: f64,
    #[serde(default)]
    pub heading_magnetic: Option<f64>,
    pub pitch_deg: f64,
    pub bank_deg: f64,
    pub g_force: f64,
    pub peak_g_force: f64,
    // Observed airborne extrema since the previous poll, without a synthetic 1g floor.
    #[serde(default, skip_serializing_if="Option::is_none")]
    pub ride_g_range: Option<[f64;2]>,
    pub fuel_kg: f64,
    pub on_ground: bool,
    pub parking_brake: bool,
    pub engines_running: bool,
    pub pushback_active: bool,
    pub velocity_body_z: f64,
    pub touchdown_vs_fpm: Option<f64>,
    pub landing_lights_on: bool,
    pub seatbelts_on: bool,
    pub apu_on: bool,
    pub autopilot_on: bool,
    pub battery_on: bool,
    pub external_power_on: bool,
    pub beacon_lights_on: bool,
    pub nav_lights_on: bool,
    pub strobe_lights_on: bool,
    pub taxi_lights_on: bool,
    pub flaps_index: i32,
    pub flaps_pct: f64,
    pub gear_down: bool,
    pub spoilers_armed: bool,
    pub spoilers_pct: f64,
    pub autobrake_level: i32,
    pub reversers_engaged: bool,
    pub baro_std: bool,
    pub altimeter_qnh_hpa: f64,
    pub wind_dir_deg: f64,
    pub wind_speed_kt: f64,
    pub sim_rate: f64,
    pub is_paused: bool,
    pub is_slew: bool,
    pub stall_warning: bool,
    pub overspeed_warning: bool,
    pub crash_flag: bool,
    pub com1_mhz: f64,
    pub com2_mhz: f64,
    pub nav1_mhz: f64,
    pub nav2_mhz: f64,
    pub squawk: String,
    pub transponder_mode: i32,
    #[serde(default)]
    pub altitude_true_msl_ft: Option<f64>,
    #[serde(default)]
    pub altitude_indicated_ft: Option<f64>,
    #[serde(default)]
    pub engine1_n1_pct: Option<f64>,
    #[serde(default)]
    pub engine2_n1_pct: Option<f64>,
    #[serde(default)]
    pub reverser1_engaged: Option<bool>,
    #[serde(default)]
    pub reverser2_engaged: Option<bool>,
    #[serde(default)]
    pub lvar_status: String,
    #[serde(default)]
    pub lvar_diagnostics: Option<LvarDiagnostics>,
    #[serde(default,skip_serializing_if="Option::is_none")]
    pub wingspan_m: Option<f64>,
    #[serde(default,skip_serializing_if="Vec::is_empty")]
    pub ground_contacts: Vec<[f64;2]>,
    pub lvars: HashMap<String, f64>,
}

impl Default for SimSnapshot {
    fn default() -> Self {
        Self {
            connected: false,
            simulator: "msfs2024 (standby)".to_string(),
            aircraft_title: String::new(),
            lat: 38.7813,
            lon: -9.1359,
            altitude_msl_ft: 374.0,
            altitude_agl_ft: 0.0,
            gs_kt: 0.0,
            ias_kt: 0.0,
            vs_fpm: 0.0,
            heading_true: 21.0,
            heading_magnetic: None,
            pitch_deg: 0.0,
            bank_deg: 0.0,
            g_force: 1.0,
            peak_g_force: 1.0,
            ride_g_range: None,
            fuel_kg: 4200.0,
            on_ground: true,
            parking_brake: true,
            engines_running: false,
            pushback_active: false,
            velocity_body_z: 0.0,
            touchdown_vs_fpm: None,
            landing_lights_on: false,
            seatbelts_on: false,
            apu_on: false,
            autopilot_on: false,
            battery_on: false,
            external_power_on: false,
            beacon_lights_on: false,
            nav_lights_on: false,
            strobe_lights_on: false,
            taxi_lights_on: false,
            flaps_index: 0,
            flaps_pct: 0.0,
            gear_down: true,
            spoilers_armed: false,
            spoilers_pct: 0.0,
            autobrake_level: 0,
            reversers_engaged: false,
            baro_std: false,
            altimeter_qnh_hpa: 1013.25,
            wind_dir_deg: 0.0,
            wind_speed_kt: 0.0,
            sim_rate: 1.0,
            is_paused: false,
            is_slew: false,
            stall_warning: false,
            overspeed_warning: false,
            crash_flag: false,
            com1_mhz: 122.800,
            com2_mhz: 121.500,
            nav1_mhz: 110.50,
            nav2_mhz: 110.50,
            squawk: "2000".to_string(),
            transponder_mode: 1,
            altitude_true_msl_ft: None,
            altitude_indicated_ft: None,
            engine1_n1_pct: None,
            engine2_n1_pct: None,
            reverser1_engaged: None,
            reverser2_engaged: None,
            lvar_status: String::from("unavailable"),
            lvar_diagnostics: None, wingspan_m:None, ground_contacts:Vec::new(),
            lvars: HashMap::new(),
        }
    }
}

pub trait SimProvider: Send + Sync {
    fn name(&self) -> &'static str;
    fn read_snapshot(&mut self) -> SimSnapshot;
}

pub use simconnect::SimConnectProvider;
pub use xplane::XPlaneUdpProvider;

#[cfg(test)] mod compatibility_tests {
    use super::*;
    #[test] fn older_snapshot_without_bridge_diagnostics_is_readable() {
        let mut old=serde_json::to_value(SimSnapshot::default()).unwrap();old.as_object_mut().unwrap().remove("lvar_diagnostics");
        let restored:SimSnapshot=serde_json::from_value(old).unwrap();assert!(restored.lvar_diagnostics.is_none());
    }
}
