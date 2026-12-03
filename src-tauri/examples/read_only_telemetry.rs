//! Opens an independent SimConnect reader. No flight, network, journal or simulator-control calls.
use jgo_acars_lib::sim::{SimConnectProvider,SimProvider};
use std::{time::{Duration,Instant},thread};
fn main() {
    let require_fenix=std::env::args().any(|a|a=="--require-fenix");
    let mut provider=SimConnectProvider::default();let start=Instant::now();let mut previous=String::new();let mut ready=false;
    while start.elapsed()<Duration::from_secs(30) {
        let snapshot=provider.read_snapshot();
        let mut names:Vec<_>=snapshot.lvars.keys().cloned().collect();names.sort();
        let summary=serde_json::json!({"elapsed_sec":start.elapsed().as_secs(),"connected":snapshot.connected,"aircraft_title":snapshot.aircraft_title,
            "lvar_status":snapshot.lvar_status,"lvar_count":names.len(),"names":names});
        let fingerprint=format!("{}|{}|{}|{}",snapshot.connected,snapshot.aircraft_title,snapshot.lvar_status,names.len());
        if fingerprint!=previous {println!("{}",summary);previous=fingerprint;}
        if snapshot.connected&&!snapshot.aircraft_title.is_empty()&&snapshot.lvar_status=="ready"&&!names.is_empty()&&(!require_fenix||(snapshot.aircraft_title.to_lowercase().contains("fenix")&&names.iter().any(|n|n.starts_with("S_")))) {
            ready=true;
            if start.elapsed()>Duration::from_secs(10) {println!("Verified title and live L-Var reception through the actual provider (required-aircraft check satisfied).");break;}
        }
        thread::sleep(Duration::from_millis(250));
    }
    if !ready {std::process::exit(2);}
}
