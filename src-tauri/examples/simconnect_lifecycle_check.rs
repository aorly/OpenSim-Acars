//! Independent read-only regression probe: session drops and worker exits must not unload SimConnect.
use jgo_acars_lib::sim::{SimConnectProvider,SimProvider};
use std::{ffi::{c_char,c_void},thread,time::Duration};
#[link(name="kernel32")]
extern "system" {fn GetModuleHandleA(name:*const c_char)->*mut c_void;}
fn main() {
    let mut connected=false;
    for cycle in 0..12 {
        let observed=thread::spawn(||{
            let mut reader=SimConnectProvider::default();let mut connected=false;
            for _ in 0..4 {let snapshot=reader.read_snapshot();connected|=snapshot.connected;thread::sleep(Duration::from_millis(250));}
            connected
        }).join().expect("simulator worker failed");
        connected|=observed;
        assert!(!unsafe{GetModuleHandleA(c"SimConnect.dll".as_ptr())}.is_null(),"SimConnect unloaded after session drop");
        println!("Session {}/12 closed; DLL resident; worker exited safely; connected={observed}",cycle+1);
        thread::sleep(Duration::from_secs(2));
    }
    assert!(connected,"No actual simulator data received during lifecycle check");
    println!("Passed 12 live read-only session/worker lifecycles without DLL unloading.");
}
