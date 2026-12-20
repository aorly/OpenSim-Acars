use super::{SimProvider, SimSnapshot, LvarDiagnostics};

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
    ("PLANE ALTITUDE", "feet"),
    ("PLANE HEADING DEGREES MAGNETIC", "degrees"),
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
    altitude_true_msl_ft: f64,
    heading_magnetic: f64,
}

#[cfg(target_os = "windows")]
mod win_ffi {
    use super::{AcarsSimData, REQUIRED_SIMVARS, LvarDiagnostics};
    use libloading::{Library, Symbol};
    use std::collections::HashMap;
    use std::ffi::{c_char, c_void, CString};
    use std::path::PathBuf;
    use std::sync::OnceLock;

    const SIMCONNECT_OBJECT_ID_USER: u32 = 0;
    const SIMCONNECT_PERIOD_SIM_FRAME: u32 = 3;
    const SIMCONNECT_PERIOD_SECOND: u32 = 4;
    const SIMCONNECT_DATATYPE_FLOAT64: u32 = 4;
    const SIMCONNECT_DATATYPE_STRING256: u32 = 9;
    const SIMCONNECT_RECV_ID_SIMOBJECT_DATA: u32 = 8;
    const SIMCONNECT_RECV_ID_CLIENT_DATA: u32 = 16;
    const DEF_ID: u32 = 1;
    const REQ_ID: u32 = 1;
    const TITLE_DEF_ID: u32 = 2;
    const TITLE_REQ_ID: u32 = 2;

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
        "I_OH_PNEUMATIC_PACK_1_U",
        "I_OH_PNEUMATIC_PACK_2_U",
        "S_OH_PNEUMATIC_ENG1_ANTI_ICE",
        "S_OH_PNEUMATIC_ENG2_ANTI_ICE",
        "INI_BATTERY_1_SWITCH",
        "INI_BATTERY_2_SWITCH",
        "INI_BATTERY_EMER1_SWITCH",
        "INI_BATTERY_EMER2_SWITCH",
        "INI_ENG_ANTI_ICE1_STATE",
        "INI_ENG_ANTI_ICE2_STATE",
        "INI_GEN_EXT1_SWITCH",
        "INI_GEN_EXT2_SWITCH",
        "A22X L Cowl Anti Ice",
        "A22X R Cowl Anti Ice",
        // Misc airliners (Aerosoft / TBM / etc.)
        "Any_Exit_open_L",
        "Any_Exit_open_R",
        "Battery1Switch",
        "Battery2Switch",
        "NavLightSwitch",
        "StrobeLightSwitch",
    ];
    // Enumerated by MobiFlight. Keep the existing companion packet schema compatible.
    const A220_EXTRA: &[&str] = &["A22X No PED Lights", "A22X Passenger Oxygen",
        "A22X Cockpit Door Open", "A22X APU Door", "A22X NLG Door"];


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

    type FnOpen = unsafe extern "system" fn(*mut *mut c_void, *const c_char, *mut c_void, u32, *mut c_void, u32) -> i32;
    type FnClose = unsafe extern "system" fn(*mut c_void) -> i32;
    type FnAddToDef = unsafe extern "system" fn(*mut c_void, u32, *const c_char, *const c_char, u32, f32, u32) -> i32;
    type FnRequestData = unsafe extern "system" fn(*mut c_void, u32, u32, u32, u32, u32, u32, u32, u32) -> i32;
    type FnGetNextDispatch = unsafe extern "system" fn(*mut c_void, *mut *mut SimConnectRecv, *mut u32) -> i32;
    // Independent optional definitions keep the main snapshot ABI unchanged.
    type RequestNearby = unsafe extern "system" fn(*mut c_void,u32,u32,u32,u32)->i32;
    const SPAN_ID:u32=17501;
    const NEARBY_ID:u32=17502;
    const BY_TYPE:u32=9;
    const AIRCRAFT:u32=2;
    pub struct DynamicSimConnect {
        nearby:Option<RequestNearby>,
        last_scan:Option<std::time::Instant>,
        contacts:HashMap<u32,([f64;2],std::time::Instant)>,
        pub span:Option<(f64,std::time::Instant)>,

        _lib: &'static Library,
        handle: *mut c_void,
        fn_close: FnClose,
        fn_get_next: FnGetNextDispatch,
        bridge: Option<crate::sim::mobiflight::MobiFlightBridge>,
        read_only: Option<crate::sim::read_only_lvars::ReadOnlyLVars>,
        mobiflight_values: HashMap<String,f64>,
    }

    unsafe impl Send for DynamicSimConnect {}
    unsafe impl Sync for DynamicSimConnect {}

    fn simconnect_library() -> Result<&'static Library, &'static str> {
            // SimConnect owns asynchronous Windows callbacks that can outlive a closed session.
            // Keep the DLL resident until process exit; dropping a session closes only its handle.
            static LIBRARY: OnceLock<Library> = OnceLock::new();
            if let Some(library)=LIBRARY.get() {return Ok(library);}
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

            let loaded = candidates
                .into_iter()
                .find_map(|p| unsafe { Library::new(p).ok() })
                .ok_or("msfs2024 (SimConnect.dll missing)")?;
            Ok(LIBRARY.get_or_init(||loaded))
    }

    pub fn read_ground(ident:&str)->Result<crate::simulator_ground::Ground,&'static str>{
        use std::time::{Duration,Instant};
        type AddField=unsafe extern "system" fn(*mut c_void,u32,*const c_char)->i32;
        type Request=unsafe extern "system" fn(*mut c_void,u32,u32,*const c_char,*const c_char)->i32;
        let lib=simconnect_library()?;
        let airport=CString::new(ident).map_err(|_|"Invalid airport identifier")?;
        unsafe {
            let open=lib.get::<FnOpen>(b"SimConnect_Open").map_err(|_|"SimConnect unavailable")?;
            let close=*lib.get::<FnClose>(b"SimConnect_Close").map_err(|_|"SimConnect unavailable")?;
            let next=lib.get::<FnGetNextDispatch>(b"SimConnect_GetNextDispatch").map_err(|_|"SimConnect unavailable")?;
            let add=lib.get::<AddField>(b"SimConnect_AddToFacilityDefinition").map_err(|_|"Airport geometry is unavailable in this SimConnect version")?;
            let request=lib.get::<Request>(b"SimConnect_RequestFacilityData").map_err(|_|"Airport geometry is unavailable in this SimConnect version")?;
            let mut handle=std::ptr::null_mut();
            if open(&mut handle,c"OpenSim Ground Map".as_ptr(),std::ptr::null_mut(),0,std::ptr::null_mut(),0)!=0 || handle.is_null(){return Err("MSFS is disconnected");}
            struct Session(*mut c_void,FnClose);
            impl Drop for Session{fn drop(&mut self){unsafe{(self.1)(self.0);}}}
            let _guard=Session(handle,close);
            for name in crate::simulator_ground::FIELDS {
                let field=CString::new(*name).unwrap();
                if add(handle,1,field.as_ptr())!=0{return Err("MSFS rejected the airport definition");}
            }
            if request(handle,1,2,airport.as_ptr(),c"".as_ptr())!=0{return Err("Airport request declined");}
            let mut result=crate::simulator_ground::Ground::default();
            let deadline=Instant::now()+Duration::from_secs(12);
            while Instant::now()<deadline {
                let mut packet=std::ptr::null_mut();let mut size=0;
                if next(handle,&mut packet,&mut size)!=0 || packet.is_null(){std::thread::sleep(Duration::from_millis(10));continue;}
                let bytes=std::slice::from_raw_parts(packet.cast::<u8>(),size as usize);
                if bytes.len()<16 {continue;}
                let kind=u32::from_le_bytes(bytes[8..12].try_into().unwrap());
                if kind==1 {return Err("MSFS rejected the airport geometry request");}
                if bytes[12..16]!=2u32.to_le_bytes(){continue;}
                match kind {
                    28=>result.receive(bytes)?,
                    29=>return if result.complete(){Ok(result)}else{Err("No airport geometry returned")},
                    _=>{}
                }
            }
            Err("Airport geometry request timed out")
        }
    }

    pub fn nearby_airports() -> Result<Vec<crate::simulator_map::Airport>, &'static str> {
        nearby_facilities(0)
    }
    pub fn nearby_facilities(kind:u32) -> Result<Vec<crate::simulator_map::Airport>, &'static str> {
        use std::{collections::BTreeMap, time::{Duration,Instant}};
        let lib=simconnect_library()?;
        unsafe {
            let open=lib.get::<FnOpen>(b"SimConnect_Open").map_err(|_|"SimConnect unavailable")?;
            let close=*lib.get::<FnClose>(b"SimConnect_Close").map_err(|_|"SimConnect unavailable")?;
            let next=lib.get::<FnGetNextDispatch>(b"SimConnect_GetNextDispatch").map_err(|_|"SimConnect unavailable")?;
            type Request=unsafe extern "system" fn(*mut c_void,u32,u32)->i32;
            let request=lib.get::<Request>(b"SimConnect_RequestFacilitiesList_EX1").map_err(|_|"This SimConnect version lacks the nearby-airport API")?;
            let mut handle=std::ptr::null_mut();
            if open(&mut handle,c"OpenSim EFB Map".as_ptr(),std::ptr::null_mut(),0,std::ptr::null_mut(),0)!=0 || handle.is_null(){return Err("Could not connect to MSFS");}
            struct Session(*mut c_void,FnClose);
            impl Drop for Session {fn drop(&mut self){unsafe{(self.1)(self.0);}}}
            let _session=Session(handle,close);
            if request(handle,kind,1)!=0{return Err("MSFS declined the nearby-airport request");}
            let deadline=Instant::now()+Duration::from_secs(8);
            let mut chunks=BTreeMap::new();
            while Instant::now()<deadline {
                let mut packet=std::ptr::null_mut();let mut size=0;
                if next(handle,&mut packet,&mut size)!=0 || packet.is_null(){
                    std::thread::sleep(Duration::from_millis(20)); continue;
                }
                let bytes=std::slice::from_raw_parts(packet.cast::<u8>(),size as usize);
                if let Some((page,total,airports))=crate::simulator_map::decode_list(bytes,kind) {
                    chunks.insert(page,airports);
                    if chunks.len()==total as usize{return Ok(chunks.into_values().flatten().collect());}
                }
            }
            Err("MSFS did not return a complete airport list in time")
        }
    }

    impl DynamicSimConnect {
        pub fn try_connect() -> Result<Self, &'static str> {
            let lib=simconnect_library()?;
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

                let add_number=|id,name:&str,unit:&str|{
                    let name=CString::new(name).unwrap();
                    let unit=CString::new(unit).unwrap();
                    fn_add(handle,id,name.as_ptr(),unit.as_ptr(),SIMCONNECT_DATATYPE_FLOAT64,0.,u32::MAX)==0
                };
                if add_number(SPAN_ID,"WING SPAN","feet"){
                    fn_req(handle,SPAN_ID,SPAN_ID,SIMCONNECT_OBJECT_ID_USER,SIMCONNECT_PERIOD_SECOND,0,0,0,0);
                }
                let nearby=if add_number(NEARBY_ID,"PLANE LONGITUDE","degrees") &&
                              add_number(NEARBY_ID,"PLANE LATITUDE","degrees") &&
                              add_number(NEARBY_ID,"SIM ON GROUND","bool"){
                    lib.get::<RequestNearby>(b"SimConnect_RequestDataOnSimObjectType").ok().map(|s|*s)
                }else{None};
                let read_only=crate::sim::read_only_lvars::ReadOnlyLVars::attach(&lib,handle,SUBSCRIBED_LVARS);
                let mobiflight_names = [SUBSCRIBED_LVARS, A220_EXTRA].concat();
                let bridge=crate::sim::mobiflight::MobiFlightBridge::attach(&lib,handle,&mobiflight_names);

                Ok(Self {
                    _lib: lib,
                    handle,
                    fn_close,
                    fn_get_next,
                    nearby,last_scan:None,contacts:HashMap::new(),span:None,
                    bridge,read_only,mobiflight_values:HashMap::new(),
                })
            }
        }

        pub fn lvar_status(&self)->String {if self.read_only.as_ref().is_some_and(|r|r.fresh()){return "ready".to_string();}self.bridge.as_ref().map(|b|b.status()).unwrap_or("unavailable").to_string()}

        pub fn lvar_diagnostics(&self)->LvarDiagnostics {
            let companion_ready=self.read_only.as_ref().is_some_and(|r|r.fresh());
            let fallback=self.bridge.as_ref().map(|b|b.status()).unwrap_or("unavailable");
            LvarDiagnostics {
                source:if companion_ready {"opensim_read_only"}else if fallback=="ready" {"mobiflight"}else{"none"}.into(),
                companion_status:if companion_ready {"ready"}else if self.read_only.as_ref().is_some_and(|r|r.stale()) {"stale"}else{"waiting_for_module"}.into(),
                mobiflight_status:fallback.into(),configured_count:SUBSCRIBED_LVARS.len()+if fallback=="ready" {A220_EXTRA.len()} else {0},
            }
        }

        pub fn ground_contacts(&mut self,ground:bool,lon:f64,lat:f64)->Vec<[f64;2]>{
            if !ground{self.contacts.clear();return Vec::new();}
            if let Some(request)=self.nearby{
                if self.last_scan.is_none_or(|t|t.elapsed().as_secs()>=4){
                    self.last_scan=Some(std::time::Instant::now());
                    unsafe{request(self.handle,NEARBY_ID,NEARBY_ID,5000,AIRCRAFT);}
                }
            }
            self.contacts.retain(|_,(_,t)|t.elapsed().as_secs()<9);
            self.contacts.values().filter_map(|(p,_)|{
                let separation=((p[0]-lon)*lat.to_radians().cos()).hypot(p[1]-lat)*111120.;
                (5.0..=5500.).contains(&separation).then_some(*p)
            }).collect()
        }
        pub fn poll_latest(
            &mut self,
            lvars: &mut HashMap<String, f64>,
            aircraft_title: &mut String,
        ) -> Option<(AcarsSimData, f64, Option<[f64;2]>)> {
            let mut latest: Option<AcarsSimData> = None;
            let mut peak_g: f64 = 1.0;
            let mut range:Option<[f64;2]>=None;
            unsafe {
                if let Some(bridge)=&mut self.bridge {bridge.tick(&mut self.mobiflight_values);}
                let mut ptr: *mut SimConnectRecv = std::ptr::null_mut();
                let mut size: u32 = 0;
                let mut received=0;
                while received<10000 && (self.fn_get_next)(self.handle, &mut ptr, &mut size) == 0 && !ptr.is_null() {
                    received+=1;
                    if size<12 {continue;}
                    if (*ptr).dw_id==BY_TYPE && size>=64 {
                        let pkt=ptr as *const SimConnectRecvSimobjectData;
                        if (*pkt).dw_request_id==NEARBY_ID && (*pkt).dw_define_id==NEARBY_ID && (*pkt).dw_define_count==3 {
                            let id=(*pkt).dw_object_id;
                            let [lon,lat,ground]=std::ptr::read_unaligned((ptr as *const u8).add(40) as *const [f64;3]);
                            if ground!=0. && ground.is_finite() && lon.abs()<=180. && lat.abs()<=90. && (self.contacts.len()<256 || self.contacts.contains_key(&id)){
                                self.contacts.insert(id,([lon,lat],std::time::Instant::now()));
                            }else{self.contacts.remove(&id);}
                        }
                    } else if (*ptr).dw_id == SIMCONNECT_RECV_ID_SIMOBJECT_DATA {
                        if size<40 {continue;}
                        let pkt = ptr as *const SimConnectRecvSimobjectData;
                        if (*pkt).dw_request_id==SPAN_ID && (*pkt).dw_define_id==SPAN_ID && size>=48 && (*pkt).dw_define_count==1 {
                            let metres=std::ptr::read_unaligned((ptr as *const u8).add(40) as *const f64)*0.3048;
                            self.span=(1.0..=150.).contains(&metres).then(||(metres,std::time::Instant::now()));
                        } else if (*pkt).dw_request_id == REQ_ID && size as usize>=std::mem::size_of::<SimConnectRecvSimobjectData>() {
                            let d = (*pkt).data;
                            if d.g_force.is_finite() && d.g_force > peak_g {
                                peak_g = d.g_force;
                            }
                            if d.on_ground==0.0 && d.is_slew==0.0 && d.is_paused==0.0 &&
                                d.bank_deg.abs()<18.0 && d.g_force.is_finite() && d.g_force>0.0 {
                                let bounds=range.get_or_insert([d.g_force,d.g_force]);
                                bounds[0]=bounds[0].min(d.g_force);
                                bounds[1]=bounds[1].max(d.g_force);
                            } else { range=None; }
                            latest = Some(d);
                        } else if (*pkt).dw_request_id == TITLE_REQ_ID && size as usize>=std::mem::size_of::<SimConnectRecvTitleData>() {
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
                        if let Some(reader)=&mut self.read_only {reader.receive(std::slice::from_raw_parts(ptr.cast::<u8>(),size as usize));}
                        if let Some(bridge)=&mut self.bridge {
                            bridge.receive(std::slice::from_raw_parts(ptr.cast::<u8>(),size as usize),&mut self.mobiflight_values);
                        }
                    }
                }
            }
            lvars.clear();
            if self.bridge.as_ref().is_some_and(|bridge| bridge.status()=="ready") {
                lvars.clone_from(&self.mobiflight_values);
            }
            if let Some(reader)=&self.read_only {reader.merge(lvars);}
            latest.map(|d| (d, peak_g, range))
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
    last_data: Option<std::time::Instant>,
}

impl Default for SimConnectProvider {
    fn default() -> Self {
        Self {
            #[cfg(target_os = "windows")]
            session: None,
            last: SimSnapshot::default(),
            last_data:None,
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
        self.last.ride_g_range=None;
        #[cfg(target_os = "windows")]
        {
            if self.session.is_none() {
                match win_ffi::DynamicSimConnect::try_connect() {
                    Ok(sess) => {
                        self.session = Some(sess);
                        // Also expire sessions which never deliver an initial snapshot.
                        self.last_data = Some(std::time::Instant::now());
                        self.last.connected = false;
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
                if let Some((d, peak_g, ride_g_range)) = sess.poll_latest(&mut self.last.lvars, &mut next_title) {
                    self.last_data=Some(std::time::Instant::now());
                    // Do not combine cached switches from unrelated aircraft.
                    let title=next_title.to_ascii_lowercase();
                    let fenix=title.contains("fenix")||title.contains("fnx");
                    let synaptic=title.contains("a220")||title.contains("a22x")||title.contains("synaptic");
                    let ini=title.contains("inibuilds")||title.contains("a350")||title.contains("a300")||title.contains("a310");
                    let fbw=title.contains("flybywire")||title.contains("a32nx")||title.contains("fbw");
                    let read=|name:&str|self.last.lvars.get(name).filter(|v|v.is_finite()).map(|v|*v>=1.);
                    let on=|name:&str|read(name)==Some(true);
                    let lvar_apu=(fenix && on("S_OH_ELEC_APU_MASTER") && on("I_OH_ELEC_APU_START_U"))
                        || (ini && on("INI_APU_MASTER_SWITCH"))
                        || (synaptic && on("A22X APU Switch"))
                        || (fbw && on("A32NX_OVHD_APU_MASTER_SW_PB_IS_ON"));
                    let lvar_brake=if fenix{read("S_MIP_PARKING_BRAKE")}else if synaptic{read("A22X Parking Brake")}else{None};
                    let lvar_spoilers_arm=fenix && on("S_PED_SPOILER_ARM");
                    let lvar_baro_std=fenix && on("S_FC_CAPT_EFIS_BARO_STD");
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
                        heading_magnetic: if d.heading_magnetic.is_finite() {Some(d.heading_magnetic.rem_euclid(360.0))} else {None},
                        pitch_deg: -d.pitch_deg,
                        bank_deg: -d.bank_deg,
                        g_force: if d.g_force > 0.0 { d.g_force } else { 1.0 },
                        ride_g_range,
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
                        seatbelts_on: d.seatbelts_on > 0.5,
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
                        altitude_true_msl_ft: Some(d.altitude_true_msl_ft),
                        altitude_indicated_ft: Some(d.altitude_msl_ft),
                        engine1_n1_pct: Some(d.eng1_n1),engine2_n1_pct: Some(d.eng2_n1),
                        reverser1_engaged: Some(d.rev1_engaged>0.5),reverser2_engaged: Some(d.rev2_engaged>0.5),
                        lvar_status: sess.lvar_status(),
                        lvar_diagnostics: Some(sess.lvar_diagnostics()),
                        wingspan_m:sess.span.filter(|(_,t)|t.elapsed().as_secs()<4).map(|(m,_)|m),
                        ground_contacts:sess.ground_contacts(d.on_ground>0.5,d.lon,d.lat),
                        lvars: self.last.lvars.clone(),
                    };
                }
            }
        }
        if self.last_data.is_some_and(|t|t.elapsed()>std::time::Duration::from_secs(3)) {
            self.last.connected=false;self.last.lvars.clear();self.last.lvar_status="stale".to_string();
        }
        #[cfg(target_os="windows")]
        if self.last_data.is_some_and(|t|t.elapsed()>std::time::Duration::from_secs(10)) {self.session=None;self.last_data=None;}
        self.last.clone()
    }
}

#[cfg(test)]
mod packet_layout_tests {
    use super::*;
    #[test]
    fn magnetic_heading_is_appended_without_shifting_existing_simvars() {
        assert_eq!(REQUIRED_SIMVARS.len()*std::mem::size_of::<f64>(),std::mem::size_of::<AcarsSimData>());
        assert_eq!(REQUIRED_SIMVARS.last().unwrap(), &("PLANE HEADING DEGREES MAGNETIC", "degrees"));
        let d=AcarsSimData { heading_magnetic:270.0,..Default::default() };
        let heading=d.heading_magnetic;assert_eq!(heading,270.0);
    }
}

#[cfg(windows)]
pub use win_ffi::{nearby_airports,nearby_facilities,read_ground};
