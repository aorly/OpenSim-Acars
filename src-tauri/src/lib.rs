pub mod discord;
pub mod flight;
pub mod scenery;
pub mod support;
pub mod sim;
pub mod tablet;
pub mod update_guard;
#[cfg(target_os="windows")]
pub mod updates;

use discord::DiscordRpcManager;
use flight::FlightJournal;
use scenery::SceneryScanResult;
use serde::{Deserialize, Serialize};
use sim::{SimConnectProvider, SimProvider, SimSnapshot, XPlaneUdpProvider};
use tablet::{TabletServerInfo, TabletServerManager};
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Emitter, Manager, State,
};

#[derive(Debug, Deserialize)]
struct NativeHttpRequest {
    url: String,
    method: String,
    headers: HashMap<String, String>,
    body: Option<String>,
}

#[derive(Debug, Serialize)]
struct NativeHttpResponse {
    status: u16,
    body: String,
}

#[tauri::command]
async fn native_http_request(req: NativeHttpRequest) -> Result<NativeHttpResponse, String> {
    let client = reqwest::Client::builder()
        .user_agent("OpenSim-ACARS/0.2.0 (+https://github.com/aorly/OpenSim-Acars)")
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())?;

    let method = reqwest::Method::from_bytes(req.method.as_bytes()).map_err(|e| e.to_string())?;
    let mut builder = client.request(method, &req.url);
    for (k, v) in req.headers {
        builder = builder.header(&k, &v);
    }
    if let Some(body) = req.body {
        builder = builder.body(body);
    }

    let resp = builder.send().await.map_err(|e| e.to_string())?;
    let status = resp.status().as_u16();
    let body = resp.text().await.map_err(|e| e.to_string())?;
    Ok(NativeHttpResponse { status, body })
}

struct AppState {
    simconnect: Mutex<SimConnectProvider>,
    xplane: Mutex<XPlaneUdpProvider>,
    discord: DiscordRpcManager,
    tablet: TabletServerManager,
    flight_gate: Mutex<update_guard::FlightUpdateGate>,
}

#[tauri::command]
fn tablet_start_server(port: Option<u16>, state: State<AppState>) -> Result<TabletServerInfo, String> {
    state.tablet.start(port)
}

#[tauri::command]
fn tablet_stop_server(state: State<AppState>) -> TabletServerInfo {
    state.tablet.stop()
}

#[tauri::command]
fn tablet_server_info(state: State<AppState>) -> TabletServerInfo {
    state.tablet.info()
}

#[tauri::command]
fn tablet_push_state(state_json: String, state: State<AppState>) {
    state.tablet.push_state(state_json);
}

#[tauri::command]
fn set_flight_active(active: bool, state: State<AppState>) -> Result<(),String> {
    state.flight_gate.lock().map_err(|e|e.to_string())?.set_active(active)
}
#[tauri::command]
fn reserve_flight_start(state:State<AppState>)->Result<(),String> {state.flight_gate.lock().map_err(|e|e.to_string())?.reserve_flight()}
#[tauri::command]
fn finish_flight_start(active:bool,state:State<AppState>)->Result<(),String> {state.flight_gate.lock().map_err(|e|e.to_string())?.finish_start(active);Ok(())}

#[tauri::command]
fn hide_to_tray(window: tauri::WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|e| e.to_string())
}

#[tauri::command]
fn force_close_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn set_always_on_top(enabled: bool, window: tauri::WebviewWindow) -> Result<(), String> {
    window.set_always_on_top(enabled).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_window_compact(compact: bool, window: tauri::WebviewWindow) -> Result<(), String> {
    let size = if compact {
        tauri::LogicalSize::new(560.0, 128.0)
    } else {
        tauri::LogicalSize::new(560.0, 840.0)
    };
    window.set_size(size).map_err(|e| e.to_string())
}

#[tauri::command]
fn set_window_mode(mode: String, window: tauri::WebviewWindow) -> Result<(), String> {
    let size = match mode.as_str() {
        "mini" => tauri::LogicalSize::new(560.0, 128.0),
        "tablet" => tauri::LogicalSize::new(1280.0, 840.0),
        _ => tauri::LogicalSize::new(560.0, 840.0),
    };
    window.set_size(size).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("Only http/https URLs are allowed".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = url;
    }
    Ok(())
}

#[tauri::command]
fn get_sim_snapshot(provider: Option<String>, state: State<AppState>) -> SimSnapshot {
    match provider.as_deref() {
        Some("xplane") => state.xplane.lock().unwrap().read_snapshot(),
        _ => state.simconnect.lock().unwrap().read_snapshot(),
    }
}

#[tauri::command]
fn detect_scenery_folders() -> Vec<String> {
    scenery::detect_msfs_community_folders()
}

#[tauri::command]
fn scan_installed_airports(simulator: String, folders: Vec<String>) -> SceneryScanResult {
    scenery::scan_folders(&simulator, &folders)
}

#[tauri::command]
fn journal_append(entry: serde_json::Value) -> Result<(), String> {
    FlightJournal::new(FlightJournal::default_path()).append(&entry)
}

#[tauri::command]
fn journal_load() -> Result<Vec<serde_json::Value>, String> {
    FlightJournal::new(FlightJournal::default_path()).read_all()
}

#[tauri::command]
fn journal_clear() -> Result<(), String> {
    FlightJournal::new(FlightJournal::default_path()).clear()
}

#[tauri::command]
fn discord_update_presence(
    callsign: String,
    departure: String,
    arrival: String,
    aircraft: String,
    phase: String,
    altitude_ft: i32,
    state: State<AppState>,
) {
    state
        .discord
        .update_flight(&callsign, &departure, &arrival, &aircraft, &phase, altitude_ft);
}

#[tauri::command]
fn discord_clear_presence(state: State<AppState>) {
    state.discord.clear();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_id = std::env::var("JGO_DISCORD_APP_ID")
        .unwrap_or_else(|_| "1261300609970077716".to_string());
    let app_state = AppState {
        simconnect: Mutex::new(SimConnectProvider::default()),
        xplane: Mutex::new(XPlaneUdpProvider::new("127.0.0.1:49003")),
        discord: DiscordRpcManager::new(&app_id),
        tablet: TabletServerManager::default(),
        flight_gate: Mutex::new(update_guard::FlightUpdateGate::default()),
    };

    let builder=tauri::Builder::default();
    #[cfg(target_os="windows")]
    let builder=builder.plugin(tauri_plugin_updater::Builder::new().build()).manage(updates::SoftwareUpdater::default());
    builder.on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                if state.flight_gate.lock().map(|g|g.active||g.starting).unwrap_or(true) {
                    api.prevent_close();
                    let _ = window.emit("close-requested-during-flight", ());
                }
            }
        })
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "Show OpenSim ACARS", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;

            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("OpenSim ACARS")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray = tray.icon(icon);
            }
            let _ = tray.build(app)?;
            #[cfg(target_os="windows")]
            updates::restore_on_startup(app.handle());
            Ok(())
        })
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            native_http_request,
            support::export_support_package,
            set_flight_active,
            reserve_flight_start,
            finish_flight_start,
            #[cfg(target_os="windows")]
            updates::updater_status,
            #[cfg(target_os="windows")]
            updates::updater_check,
            #[cfg(target_os="windows")]
            updates::updater_install,
            hide_to_tray,
            force_close_app,
            set_always_on_top,
            set_window_compact,
            set_window_mode,
            open_external_url,
            get_sim_snapshot,
            detect_scenery_folders,
            scan_installed_airports,
            journal_append,
            journal_load,
            journal_clear,
            discord_update_presence,
            discord_clear_presence,
            tablet_start_server,
            tablet_stop_server,
            tablet_server_info,
            tablet_push_state
        ])
        .run(tauri::generate_context!())
        .expect("error while running JGO ACARS");
}
