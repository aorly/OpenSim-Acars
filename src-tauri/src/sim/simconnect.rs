use super::{SimProvider, SimSnapshot};

/// Canonical MSFS 2020 / 2024 SimConnect SimVars required by JGO ACARS.
pub const REQUIRED_SIMVARS: &[(&str, &str)] = &[
    ("PLANE LATITUDE", "degrees"),
    ("PLANE LONGITUDE", "degrees"),
    ("INDICATED ALTITUDE", "feet"),
    ("PLANE ALT ABOVE GROUND", "feet"),
    ("GROUND VELOCITY", "knots"),
    ("AIRSPEED INDICATED", "knots"),
    ("VERTICAL SPEED", "feet per minute"),
    ("PLANE HEADING DEGREES TRUE", "degrees"),
    ("PLANE PITCH DEGREES", "degrees"),
    ("PLANE BANK DEGREES", "degrees"),
    ("G FORCE", "GForce"),
    ("FUEL TOTAL QUANTITY WEIGHT", "kilograms"),
    ("SIM ON GROUND", "bool"),
    ("BRAKE PARKING POSITION", "bool"),
    ("ENG COMBUSTION:1", "bool"),
    ("ENG COMBUSTION:2", "bool"),
    ("TURB ENG N1:1", "percent"),
    ("TURB ENG N1:2", "percent"),
    ("PUSHBACK STATE", "enum"),
    ("VELOCITY BODY Z", "feet per second"),
    ("PLANE TOUCHDOWN NORMAL VELOCITY", "feet per minute"),
    ("LIGHT LANDING", "bool"),
    ("CABIN SEATBELTS ALERT SWITCH", "bool"),
    ("APU SWITCH", "bool"),
    ("AUTOPILOT MASTER", "bool"),
    ("ELECTRICAL MASTER BATTERY:0", "bool"),
    ("EXTERNAL POWER ON", "bool"),
    ("LIGHT BEACON", "bool"),
    ("LIGHT NAV", "bool"),
    ("LIGHT STROBE", "bool"),
    ("LIGHT TAXI", "bool"),
    ("FLAPS HANDLE INDEX", "number"),
    ("GEAR HANDLE POSITION", "bool"),
    ("KOHLSMAN SETTING MB", "millibars"),
    ("AMBIENT WIND DIRECTION", "degrees"),
    ("AMBIENT WIND VELOCITY", "knots"),
    ("SIMULATION RATE", "number"),
    ("IS SLEW ACTIVE", "bool"),
    ("SIM DISABLED", "bool"),
    ("STALL WARNING", "bool"),
    ("OVERSPEED WARNING", "bool"),
    ("CRASH SEQUENCE", "enum"),
    ("COM ACTIVE FREQUENCY:1", "MHz"),
    ("COM ACTIVE FREQUENCY:2", "MHz"),
    ("NAV ACTIVE FREQUENCY:1", "MHz"),
    ("NAV ACTIVE FREQUENCY:2", "MHz"),
    ("TRANSPONDER CODE:1", "BCO16"),
    ("TRANSPONDER STATE:1", "enum"),
    ("SPOILERS ARMED", "bool"),
    ("SPOILERS HANDLE POSITION", "percent"),
    ("AUTO BRAKE SWITCH CB", "enum"),
    ("GENERAL ENG REVERSE THRUST ENGAGED:1", "bool"),
    ("GENERAL ENG REVERSE THRUST ENGAGED:2", "bool"),
    ("TRAILING EDGE FLAPS LEFT PERCENT", "percent"),
];

#[repr(C, packed)]
#[derive(Debug, Clone, Copy, Default)]
struct AcarsSimData {
    lat: f64,
    lon: f64,
    altitude_msl_ft: f64,
    altitude_agl_ft: f64,
    gs_kt: f64,
    ias_kt: f64,
    vs_fpm: f64,
    heading_true: f64,
    pitch_deg: f64,
    bank_deg: f64,
    g_force: f64,
    fuel_kg: f64,
    on_ground: f64,
    parking_brake: f64,
    eng1_combustion: f64,
    eng2_combustion: f64,
    eng1_n1: f64,
    eng2_n1: f64,
    pushback_state: f64,
    velocity_body_z: f64,
    touchdown_normal_vel: f64,
    landing_lights_on: f64,
    seatbelts_on: f64,
    apu_on: f64,
    autopilot_on: f64,
    battery_on: f64,
    external_power_on: f64,
    beacon_lights_on: f64,
    nav_lights_on: f64,
    strobe_lights_on: f64,
    taxi_lights_on: f64,
    flaps_index: f64,
    gear_down: f64,
    altimeter_qnh_hpa: f64,
    wind_dir_deg: f64,
    wind_speed_kt: f64,
    sim_rate: f64,
    is_slew: f64,
    is_paused: f64,
    stall_warning: f64,
    overspeed_warning: f64,
    crash_flag: f64,
    com1_mhz: f64,
    com2_mhz: f64,
    nav1_mhz: f64,
    nav2_mhz: f64,
    squawk_bco16: f64,
    transponder_state: f64,
    spoilers_armed: f64,
    spoilers_pct: f64,
    autobrake_level: f64,
    rev1_engaged: f64,
    rev2_engaged: f64,
    flaps_pct: f64,
}

#[cfg(target_os = "windows")]
mod win_ffi {
    use super::{AcarsSimData, REQUIRED_SIMVARS};
    use libloading::{Library, Symbol};
    use std::collections::HashMap;
    use std::ffi::{c_char, c_void, CString};
    use std::path::PathBuf;

    const SIMCONNECT_OBJECT_ID_USER: u32 = 0;
    const SIMCONNECT_PERIOD_SIM_FRAME: u32 = 2;
    const SIMCONNECT_PERIOD_SECOND: u32 = 4;
    const SIMCONNECT_CLIENT_DATA_PERIOD_ON_SET: u32 = 3;
    const SIMCONNECT_DATATYPE_FLOAT64: u32 = 4;
    const SIMCONNECT_DATATYPE_STRING256: u32 = 8;
    const SIMCONNECT_RECV_ID_SIMOBJECT_DATA: u32 = 8;
    const SIMCONNECT_RECV_ID_CLIENT_DATA: u32 = 9;
    const DEF_ID: u32 = 1;
    const REQ_ID: u32 = 1;
    const TITLE_DEF_ID: u32 = 2;
    const TITLE_REQ_ID: u32 = 2;

    const MF_CDA_LVARS: u32 = 1;
    const MF_CDA_CMD: u32 = 2;
    const MF_CMD_DEF_ID: u32 = 100;
    const MF_LVAR_DEF_BASE: u32 = 200;
    const MF_LVAR_REQ_BASE: u32 = 200;

    /// GSX + full phpvms/acars-config airliner L-Vars (Fenix, iniBuilds, PMDG 737/777, iFly MAX, Synaptic A220, FBW, etc.)
    pub const SUBSCRIBED_LVARS: &[&str] = &[
        // GSX
        "FSDT_GSX_BOARDING_STATE",
        "FSDT_GSX_DEBOARDING_STATE",
        "FSDT_GSX_REFUELING_STATE",
        "FSDT_GSX_CATERING_STATE",
        "FSDT_GSX_DEPARTURE_STATE",
        "FSDT_GSX_NUMPASSENGERS_BOARDING_TOTAL",
        "FSDT_GSX_NUMPASSENGERS_DEBOARDING_TOTAL",
        "FSDT_GSX_JETWAY",
        "FSDT_GSX_GPU_STATE",
        "FSDT_GSX_CHOCKS",
        // FlyByWire A32NX
        "A32NX_OVHD_APU_MASTER_SW_PB_IS_ON",
        "A32NX_AIRLINER_VR_SPEED",
        // Fenix A319/A320/A321
        "S_MIP_PARKING_BRAKE",
        "S_OH_ELEC_APU_MASTER",
        "I_OH_ELEC_APU_START_U",
        "I_OH_ELEC_EXT_PWR_L",
        "S_OH_ELEC_BAT1",
        "S_OH_ELEC_BAT2",
        "S_OH_PNEUMATIC_PACK_1",
        "S_OH_PNEUMATIC_PACK_2",
        "S_FC_CAPT_EFIS_BARO_STD",
        "S_PED_SPOILER_ARM",
        "S_OH_EXT_LT_RWY_TURNOFF",
        "S_OH_EXT_LT_BEACON",
        "S_OH_EXT_LT_LANDING_L",
        "S_OH_EXT_LT_LANDING_R",
        "S_OH_EXT_LT_NAV_LOGO",
        "S_OH_EXT_LT_NOSE",
        "S_OH_EXT_LT_STROBE",
        "S_OH_EXT_LT_WING",
        "S_OH_INT_LT_EMER",
        "S_OH_PNEUMATIC_WING_ANTI_ICE",
        "S_OH_SIGNS",
        "S_OH_SIGNS_SEATBELT",
        // iniBuilds A300 / A350
        "INI_AIR_PACK1_BUTTON",
        "INI_AIR_PACK2_BUTTON",
        "INI_APU_MASTER_SWITCH",
        "INI_APU_START_BUTTON",
        "INI_EMER_EXIT_SWITCH",
        "INI_GPU_AVAIL",
        "INI_LIGHTS_BEACON",
        "INI_LIGHTS_LANDING",
        "INI_LIGHTS_LOGO",
        "INI_LIGHTS_NAV",
        "INI_LIGHTS_NOSE",
        "INI_LIGHTS_STROBE",
        "INI_LIGHTS_WING",
        "INI_SEATBELTS_SWITCH",
        "INI_WING_ANTI_ICE1_STATE",
        // PMDG 737 / 777
        "switch_113_73X",
        "switch_114_73X",
        "switch_117_73X",
        "switch_122_73X",
        "switch_123_73X",
        "switch_124_73X",
        "switch_125_73X",
        "switch_22_a",
        "switch_23_a",
        "switch_24_a",
        "switch_114_a",
        "switch_115_a",
        "switch_116_a",
        "switch_117_a",
        "switch_121_a",
        "switch_122_a",
        // iFly 737 MAX 8
        "VC_Beacon_Light_SW_VAL",
        "VC_Landing_Light_1_SW_VAL",
        "VC_Landing_Light_2_SW_VAL",
        "VC_Position_Light_SW_VAL",
        "VC_Taxi_Light_SW_VAL",
        "VC_Wing_Light_SW_VAL",
        // Synaptic A220
        "A22X APU Switch",
        "A22X Beacon Lights",
        "A22X Emergency Lights",
        "A22X L Landing Lights",
        "A22X L Pack Off",
        "A22X Logo Lights",
        "A22X Nav Lights",
        "A22X Nose Landing Lights",
        "A22X Parking Brake",
        "A22X R Landing Lights",
        "A22X R Pack Off",
        "A22X Seat Belt Lights",
        "A22X Strobe Lights",
        "A22X Taxi Lights",
        "A22X Wing Anti Ice",
        "A22X Wing Insp Lights",
        // Misc airliners (Aerosoft / TBM / etc.)
        "Any_Exit_open_L",
        "Any_Exit_open_R",
        "Battery1Switch",
        "Battery2Switch",
        "NavLightSwitch",
        "StrobeLightSwitch",
    ];

    #[repr(C)]
    struct SimConnectRecvTitleData {
        base: SimConnectRecv,
        dw_request_id: u32,
        dw_object_id: u32,
        dw_define_id: u32,
        dw_flags: u32,
        dw_entry_number: u32,
        dw_out_of: u32,
        dw_define_count: u32,
        title: [u8; 256],
    }

    #[repr(C)]
    struct SimConnectRecv {
        dw_size: u32,
        dw_version: u32,
        dw_id: u32,
    }

    #[repr(C)]
    struct SimConnectRecvSimobjectData {
        base: SimConnectRecv,
        dw_request_id: u32,
        dw_object_id: u32,
        dw_define_id: u32,
        dw_flags: u32,
        dw_entry_number: u32,
        dw_out_of: u32,
        dw_define_count: u32,
        data: AcarsSimData,
    }

    #[repr(C)]
    struct SimConnectRecvClientDataF64 {
        base: SimConnectRecv,
        dw_request_id: u32,
        dw_object_id: u32,
        dw_define_id: u32,
        dw_flags: u32,
        dw_entry_number: u32,
        dw_out_of: u32,
        dw_define_count: u32,
        value: f64,
    }

    type FnOpen = unsafe extern "system" fn(*mut *mut c_void, *const c_char, *mut c_void, u32, *mut c_void, u32) -> i32;
    type FnClose = unsafe extern "system" fn(*mut c_void) -> i32;
    type FnAddToDef = unsafe extern "system" fn(*mut c_void, u32, *const c_char, *const c_char, u32, f32, u32) -> i32;
    type FnRequestData = unsafe extern "system" fn(*mut c_void, u32, u32, u32, u32, u32, u32, u32, u32) -> i32;
    type FnGetNextDispatch = unsafe extern "system" fn(*mut c_void, *mut *mut SimConnectRecv, *mut u32) -> i32;
    type FnMapCda = unsafe extern "system" fn(*mut c_void, *const c_char, u32) -> i32;
    type FnAddCdaDef = unsafe extern "system" fn(*mut c_void, u32, u32, u32, f32, u32) -> i32;
    type FnReqCda = unsafe extern "system" fn(*mut c_void, u32, u32, u32, u32, u32, u32, u32, u32) -> i32;
    type FnSetCda = unsafe extern "system" fn(*mut c_void, u32, u32, u32, u32, u32, *const c_void) -> i32;

    pub struct DynamicSimConnect {
        _lib: Library,
        handle: *mut c_void,
        fn_close: FnClose,
        fn_get_next: FnGetNextDispatch,
    }

    unsafe impl Send for DynamicSimConnect {}
    unsafe impl Sync for DynamicSimConnect {}

    impl DynamicSimConnect {
        pub fn try_connect() -> Result<Self, &'static str> {
            let mut candidates: Vec<PathBuf> = vec![
                PathBuf::from("SimConnect.dll"),
                PathBuf::from(r"C:\MSFS 2024 SDK\SimConnect SDK\lib\SimConnect.dll"),
                PathBuf::from(r"C:\MSFS SDK\SimConnect SDK\lib\SimConnect.dll"),
            ];
            if let Ok(sdk) = std::env::var("MSFS_SDK") {
                candidates.push(PathBuf::from(&sdk).join("SimConnect SDK").join("lib").join("SimConnect.dll"));
            }
            if let Ok(exe) = std::env::current_exe() {
                if let Some(dir) = exe.parent() {
                    candidates.push(dir.join("SimConnect.dll"));
                }
            }

            let lib = candidates
                .into_iter()
                .find_map(|p| unsafe { Library::new(p).ok() })
                .ok_or("msfs2024 (SimConnect.dll missing)")?;

            unsafe {
                let fn_open: Symbol<FnOpen> = lib.get(b"SimConnect_Open").map_err(|_| "msfs2024 (bad dll)")?;
                let fn_close: FnClose = *lib.get::<FnClose>(b"SimConnect_Close").map_err(|_| "msfs2024 (bad dll)")?;
                let fn_add: Symbol<FnAddToDef> = lib.get(b"SimConnect_AddToDataDefinition").map_err(|_| "msfs2024 (bad dll)")?;
                let fn_req: Symbol<FnRequestData> = lib.get(b"SimConnect_RequestDataOnSimObject").map_err(|_| "msfs2024 (bad dll)")?;
                let fn_get_next: FnGetNextDispatch = *lib.get::<FnGetNextDispatch>(b"SimConnect_GetNextDispatch").map_err(|_| "msfs2024 (bad dll)")?;

                let mut handle: *mut c_void = std::ptr::null_mut();
                let name = CString::new("JGO ACARS").map_err(|_| "msfs2024 (init err)")?;
                if fn_open(&mut handle, name.as_ptr(), std::ptr::null_mut(), 0, std::ptr::null_mut(), 0) != 0 || handle.is_null() {
                    return Err("msfs2024 (waiting for sim)");
                }

                for (datum, units) in REQUIRED_SIMVARS {
                    let c_datum = CString::new(*datum).map_err(|_| "msfs2024 (init err)")?;
                    let c_units = CString::new(*units).map_err(|_| "msfs2024 (init err)")?;
                    fn_add(handle, DEF_ID, c_datum.as_ptr(), c_units.as_ptr(), SIMCONNECT_DATATYPE_FLOAT64, 0.0, u32::MAX);
                }

                fn_req(handle, REQ_ID, DEF_ID, SIMCONNECT_OBJECT_ID_USER, SIMCONNECT_PERIOD_SIM_FRAME, 0, 0, 0, 0);

                // Register TITLE string SimVar so Fenix / FBW / PMDG profiles auto-match accurately
                if let (Ok(c_title), Ok(c_empty)) = (CString::new("TITLE"), CString::new("")) {
                    fn_add(handle, TITLE_DEF_ID, c_title.as_ptr(), c_empty.as_ptr(), SIMCONNECT_DATATYPE_STRING256, 0.0, u32::MAX);
                    fn_req(handle, TITLE_REQ_ID, TITLE_DEF_ID, SIMCONNECT_OBJECT_ID_USER, SIMCONNECT_PERIOD_SECOND, 0, 0, 0, 0);
                }

                // Best-effort MobiFlight WASM L-Var channel subscription (silent no-op if WASM not installed)
                if let (Ok(map_cda), Ok(add_cda), Ok(req_cda), Ok(set_cda)) = (
                    lib.get::<FnMapCda>(b"SimConnect_MapClientDataNameToID"),
                    lib.get::<FnAddCdaDef>(b"SimConnect_AddToClientDataDefinition"),
                    lib.get::<FnReqCda>(b"SimConnect_RequestClientData"),
                    lib.get::<FnSetCda>(b"SimConnect_SetClientData"),
                ) {
                    if let (Ok(c_lvars), Ok(c_cmd)) = (
                        CString::new("MobiFlight.LVars"),
                        CString::new("MobiFlight.Command"),
                    ) {
                        map_cda(handle, c_lvars.as_ptr(), MF_CDA_LVARS);
                        map_cda(handle, c_cmd.as_ptr(), MF_CDA_CMD);
                        add_cda(handle, MF_CMD_DEF_ID, 0, 1024, 0.0, 0);

                        for (idx, lvar) in SUBSCRIBED_LVARS.iter().enumerate() {
                            let def = MF_LVAR_DEF_BASE + idx as u32;
                            let req = MF_LVAR_REQ_BASE + idx as u32;
                            let offset = (idx as u32) * 8;
                            add_cda(handle, def, offset, 8, 0.0, 0);
                            req_cda(handle, MF_CDA_LVARS, req, def, SIMCONNECT_CLIENT_DATA_PERIOD_ON_SET, 1, 0, 0, 0);

                            let mut cmd_buf = [0u8; 1024];
                            let cmd_str = format!("MF.SimVars.Add.(L:{})", lvar);
                            let bytes = cmd_str.as_bytes();
                            let len = bytes.len().min(1023);
                            cmd_buf[..len].copy_from_slice(&bytes[..len]);
                            set_cda(handle, MF_CDA_CMD, MF_CMD_DEF_ID, 0, 0, 1024, cmd_buf.as_ptr() as *const c_void);
                        }
                    }
                }

                Ok(Self {
                    _lib: lib,
                    handle,
                    fn_close,
                    fn_get_next,
                })
            }
        }

        pub fn poll_latest(
            &mut self,
            lvars: &mut HashMap<String, f64>,
            aircraft_title: &mut String,
        ) -> Option<(AcarsSimData, f64)> {
            let mut latest: Option<AcarsSimData> = None;
            let mut peak_g: f64 = 1.0;
            unsafe {
                let mut ptr: *mut SimConnectRecv = std::ptr::null_mut();
                let mut size: u32 = 0;
                while (self.fn_get_next)(self.handle, &mut ptr, &mut size) == 0 && !ptr.is_null() {
                    if (*ptr).dw_id == SIMCONNECT_RECV_ID_SIMOBJECT_DATA {
                        let pkt = ptr as *const SimConnectRecvSimobjectData;
                        if (*pkt).dw_request_id == REQ_ID {
                            let d = (*pkt).data;
                            if d.g_force.is_finite() && d.g_force > peak_g {
                                peak_g = d.g_force;
                            }
                            latest = Some(d);
                        } else if (*pkt).dw_request_id == TITLE_REQ_ID {
                            let tpkt = ptr as *const SimConnectRecvTitleData;
                            let bytes = &(*tpkt).title;
                            let end = bytes.iter().position(|&b| b == 0).unwrap_or(bytes.len());
                            if let Ok(s) = std::str::from_utf8(&bytes[..end]) {
                                let trimmed = s.trim();
                                if !trimmed.is_empty() {
                                    *aircraft_title = trimmed.to_string();
                                }
                            }
                        }
                    } else if (*ptr).dw_id == SIMCONNECT_RECV_ID_CLIENT_DATA {
                        let pkt = ptr as *const SimConnectRecvClientDataF64;
                        let req_id = (*pkt).dw_request_id;
                        if req_id >= MF_LVAR_REQ_BASE {
                            let idx = (req_id - MF_LVAR_REQ_BASE) as usize;
                            if let Some(name) = SUBSCRIBED_LVARS.get(idx) {
                                lvars.insert((*name).to_string(), (*pkt).value);
                            }
                        }
                    }
                }
            }
            latest.map(|d| (d, peak_g))
        }
    }

    impl Drop for DynamicSimConnect {
        fn drop(&mut self) {
            unsafe {
                if !self.handle.is_null() {
                    (self.fn_close)(self.handle);
                }
            }
        }
    }
}

/// Windows MSFS 2020 / 2024 SimConnect adapter.
/// Dynamically loads SimConnect.dll at runtime and auto-reconnects when MSFS launches.
pub struct SimConnectProvider {
    #[cfg(target_os = "windows")]
    session: Option<win_ffi::DynamicSimConnect>,
    last: SimSnapshot,
}

impl Default for SimConnectProvider {
    fn default() -> Self {
        Self {
            #[cfg(target_os = "windows")]
            session: None,
            last: SimSnapshot::default(),
        }
    }
}

impl SimProvider for SimConnectProvider {
    fn name(&self) -> &'static str {
        if self.last.connected {
            "msfs2024 (simconnect)"
        } else {
            "msfs2024 (standby)"
        }
    }

    fn read_snapshot(&mut self) -> SimSnapshot {
        #[cfg(target_os = "windows")]
        {
            if self.session.is_none() {
                match win_ffi::DynamicSimConnect::try_connect() {
                    Ok(sess) => {
                        self.session = Some(sess);
                        self.last.connected = true;
                        self.last.simulator = "msfs2024 (simconnect)".to_string();
                    }
                    Err(status) => {
                        self.last.connected = false;
                        self.last.simulator = status.to_string();
                    }
                }
            }
            if let Some(ref mut sess) = self.session {
                let mut next_title = self.last.aircraft_title.clone();
                if let Some((d, peak_g)) = sess.poll_latest(&mut self.last.lvars, &mut next_title) {
                    let lvar_seatbelt = self
                        .last
                        .lvars
                        .get("S_OH_SIGNS")
                        .or_else(|| self.last.lvars.get("S_OH_SIGNS_SEATBELT"))
                        .or_else(|| self.last.lvars.get("INI_SEATBELTS_SWITCH"))
                        .or_else(|| self.last.lvars.get("A22X Seat Belt Lights"))
                        .map(|v| *v >= 1.0)
                        .unwrap_or(false);
                    let lvar_apu = (self
                        .last
                        .lvars
                        .get("S_OH_ELEC_APU_MASTER")
                        .map(|v| *v >= 1.0)
                        .unwrap_or(false)
                        && self
                            .last
                            .lvars
                            .get("I_OH_ELEC_APU_START_U")
                            .map(|v| *v >= 1.0)
                            .unwrap_or(false))
                        || self
                            .last
                            .lvars
                            .get("INI_APU_MASTER_SWITCH")
                            .map(|v| *v >= 1.0)
                            .unwrap_or(false)
                        || self
                            .last
                            .lvars
                            .get("A22X APU Switch")
                            .map(|v| *v >= 1.0)
                            .unwrap_or(false)
                        || self
                            .last
                            .lvars
                            .get("A32NX_OVHD_APU_MASTER_SW_PB_IS_ON")
                            .map(|v| *v >= 1.0)
                            .unwrap_or(false);
                    let lvar_brake = self
                        .last
                        .lvars
                        .get("S_MIP_PARKING_BRAKE")
                        .or_else(|| self.last.lvars.get("A22X Parking Brake"))
                        .map(|v| *v >= 1.0);
                    let lvar_spoilers_arm = self
                        .last
                        .lvars
                        .get("S_PED_SPOILER_ARM")
                        .map(|v| *v >= 1.0)
                        .unwrap_or(false);
                    let lvar_baro_std = self
                        .last
                        .lvars
                        .get("S_FC_CAPT_EFIS_BARO_STD")
                        .map(|v| *v >= 1.0)
                        .unwrap_or(false);
                    self.last = SimSnapshot {
                        connected: true,
                        simulator: "msfs2024 (simconnect)".to_string(),
                        aircraft_title: next_title,
                        lat: d.lat,
                        lon: d.lon,
                        altitude_msl_ft: d.altitude_msl_ft,
                        altitude_agl_ft: d.altitude_agl_ft,
                        gs_kt: d.gs_kt,
                        ias_kt: d.ias_kt,
                        vs_fpm: d.vs_fpm,
                        heading_true: d.heading_true,
                        pitch_deg: -d.pitch_deg,
                        bank_deg: -d.bank_deg,
                        g_force: if d.g_force > 0.0 { d.g_force } else { 1.0 },
                        peak_g_force: if peak_g > 0.0 { peak_g } else { 1.0 },
                        fuel_kg: d.fuel_kg,
                        on_ground: d.on_ground > 0.5,
                        parking_brake: lvar_brake.unwrap_or(d.parking_brake > 0.5),
                        engines_running: d.eng1_combustion > 0.5
                            || d.eng2_combustion > 0.5
                            || d.eng1_n1 > 15.0
                            || d.eng2_n1 > 15.0,
                        pushback_active: d.on_ground > 0.5
                            && (d.velocity_body_z < -0.4
                                || (d.pushback_state >= 0.0
                                    && d.pushback_state < 2.5
                                    && (d.velocity_body_z < -0.1 || d.gs_kt > 0.5)
                                    && d.velocity_body_z <= 0.5)),
                        velocity_body_z: d.velocity_body_z,
                        touchdown_vs_fpm: if d.touchdown_normal_vel.abs() > 1.0 {
                            Some(-d.touchdown_normal_vel.abs())
                        } else {
                            None
                        },
                        landing_lights_on: d.landing_lights_on > 0.5,
                        seatbelts_on: d.seatbelts_on > 0.5 || lvar_seatbelt,
                        apu_on: d.apu_on > 0.5 || lvar_apu,
                        autopilot_on: d.autopilot_on > 0.5,
                        battery_on: d.battery_on > 0.5,
                        external_power_on: d.external_power_on > 0.5,
                        beacon_lights_on: d.beacon_lights_on > 0.5,
                        nav_lights_on: d.nav_lights_on > 0.5,
                        strobe_lights_on: d.strobe_lights_on > 0.5,
                        taxi_lights_on: d.taxi_lights_on > 0.5,
                        flaps_index: d.flaps_index.round() as i32,
                        flaps_pct: (d.flaps_pct * 10.0).round() / 10.0,
                        gear_down: d.gear_down > 0.5,
                        spoilers_armed: d.spoilers_armed > 0.5 || lvar_spoilers_arm,
                        spoilers_pct: (d.spoilers_pct * 10.0).round() / 10.0,
                        autobrake_level: d.autobrake_level.round() as i32,
                        reversers_engaged: d.rev1_engaged > 0.5 || d.rev2_engaged > 0.5,
                        baro_std: lvar_baro_std,
                        altimeter_qnh_hpa: d.altimeter_qnh_hpa,
                        wind_dir_deg: d.wind_dir_deg,
                        wind_speed_kt: d.wind_speed_kt,
                        sim_rate: if d.sim_rate > 0.0 { d.sim_rate } else { 1.0 },
                        is_paused: d.is_paused > 0.5,
                        is_slew: d.is_slew > 0.5,
                        stall_warning: d.stall_warning > 0.5,
                        overspeed_warning: d.overspeed_warning > 0.5,
                        crash_flag: d.crash_flag > 0.5,
                        com1_mhz: (d.com1_mhz * 1000.0).round() / 1000.0,
                        com2_mhz: (d.com2_mhz * 1000.0).round() / 1000.0,
                        nav1_mhz: (d.nav1_mhz * 100.0).round() / 100.0,
                        nav2_mhz: (d.nav2_mhz * 100.0).round() / 100.0,
                        squawk: format!("{:04X}", (d.squawk_bco16.max(0.0) as u32) & 0xFFFF),
                        transponder_mode: d.transponder_state.round() as i32,
                        lvars: self.last.lvars.clone(),
                    };
                }
            }
        }
        self.last.clone()
    }
}
