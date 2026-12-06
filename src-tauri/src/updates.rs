//! Signed updater. Installation is always gated natively, including recovery after a restart.
use std::{fs, path::PathBuf, sync::{Mutex, atomic::{AtomicBool,Ordering}}, time::Duration};
use serde::Serialize;
use tauri::{AppHandle,Emitter,Manager,State};
use tauri_plugin_updater::{Update,UpdaterExt};
use crate::{AppState,flight::FlightJournal};

#[derive(Clone,Serialize,Default)]
#[serde(rename_all="camelCase")]
pub struct UpdateStatus {
    pub phase:String,pub version:Option<String>,pub notes:Option<String>,pub downloaded:u64,
    pub total:Option<u64>,pub error:Option<String>,pub deferred:Option<String>,
}
pub struct SoftwareUpdater {
    status:Mutex<UpdateStatus>,pending:Mutex<Option<Update>>,busy:AtomicBool,
}
impl Default for SoftwareUpdater {
    fn default()->Self {Self{status:Mutex::new(UpdateStatus{phase:"idle".into(),..Default::default()}),pending:Mutex::new(None),busy:AtomicBool::new(false)}}
}
struct Busy<'a>(&'a AtomicBool);
impl Drop for Busy<'_> {fn drop(&mut self){self.0.store(false,Ordering::Release);}}
fn status(state:&SoftwareUpdater)->UpdateStatus {state.status.lock().unwrap_or_else(|e|e.into_inner()).clone()}
fn publish(app:&AppHandle,state:&SoftwareUpdater,value:UpdateStatus) {
    *state.status.lock().unwrap_or_else(|e|e.into_inner())=value.clone();let _=app.emit("software-update-status",value);
}
fn failure(app:&AppHandle,state:&SoftwareUpdater,message:String) {
    let mut value=status(state);value.phase="error".into();value.error=Some(message);publish(app,state,value);
}
fn cache_dir(app:&AppHandle)->Result<PathBuf,String> {app.path().app_cache_dir().map(|p|p.join("signed-updates")).map_err(|e|e.to_string())}
fn cache_paths(app:&AppHandle)->Result<(PathBuf,PathBuf),String> {let root=cache_dir(app)?;Ok((root.join("installer.bin"),root.join("pending.json")))}
fn atomic_write(path:&std::path::Path,bytes:&[u8])->Result<(),String> {
    use std::io::Write;
    fs::create_dir_all(path.parent().unwrap()).map_err(|e|e.to_string())?;
    let next=path.with_extension("next");let mut file=fs::File::create(&next).map_err(|e|e.to_string())?;
    file.write_all(bytes).and_then(|_|file.sync_all()).map_err(|e|e.to_string())?;drop(file);
    fs::rename(next,path).map_err(|e|e.to_string())
}
fn repository()->String {serde_json::from_str::<serde_json::Value>(include_str!("../../brand.config.json")).unwrap()["githubRepo"].as_str().unwrap().to_string()}
fn trusted_package(value:&str)->bool {
    let Ok(url)=reqwest::Url::parse(value)else{return false;};
    url.scheme()=="https"&&url.host_str()==Some("github.com")&&url.username().is_empty()&&url.password().is_none()&&url.query().is_none()
        &&url.path().starts_with(&format!("/{}/releases/download/",repository()))
}
fn saved_flight()->Result<bool,String> {
    crate::update_guard::saved_recording_present(&FlightJournal::default_path())
}
fn install(app:&AppHandle,state:&SoftwareUpdater)->Result<(),String> {
    let update=state.pending.lock().map_err(|e|e.to_string())?.clone().ok_or("No downloaded update is ready.")?;
    let (package,_)=cache_paths(app)?;
    let size=fs::metadata(&package).map_err(|e|e.to_string())?.len();if size>256*1024*1024{return Err("Cached update exceeds the size limit.".into());}
    let bytes=fs::read(package).map_err(|e|e.to_string())?;
    update.verify(&bytes).map_err(|_|"The update signature could not be verified. Download the update again.".to_string())?;
    // Reserve installation against flight-start commands before launching an installer.
    let app_state=app.state::<AppState>();
    app_state.flight_gate.lock().map_err(|e|e.to_string())?.begin_install(saved_flight()?)?;
    let mut value=status(state);value.phase="installing".into();value.error=None;value.deferred=None;publish(app,state,value);
    if let Err(error)=update.install(bytes) {
        app_state.flight_gate.lock().map_err(|e|e.to_string())?.installing=false;
        return Err(format!("Update installation failed: {error}"));
    }
    Ok(())
}
pub fn restore_on_startup(app:&AppHandle) {
    let state=app.state::<SoftwareUpdater>();
    let restore=||->Result<(),String>{
        let (package,manifest)=cache_paths(app)?;
        if !manifest.exists(){return Ok(());}
        if fs::metadata(&manifest).map_err(|e|e.to_string())?.len()>256*1024{return Err("Saved update metadata is invalid.".into());}
        let raw:serde_json::Value=serde_json::from_slice(&fs::read(&manifest).map_err(|e|e.to_string())?).map_err(|_|"Saved update metadata is invalid.")?;
        let updater=app.updater().map_err(|e|e.to_string())?;
        let Some(update)=updater.restore_update(raw).map_err(|e|e.to_string())?else{
            let _=fs::remove_file(package);let _=fs::remove_file(manifest);return Ok(());
        };
        if !trusted_package(update.download_url.as_str()){return Err("Saved update has an unexpected download source.".into());}
        if fs::metadata(&package).map_err(|e|e.to_string())?.len()>256*1024*1024{return Err("Saved update is too large.".into());}
        update.verify(&fs::read(&package).map_err(|e|e.to_string())?).map_err(|_|"Saved update failed signature verification.")?;
        let ready=UpdateStatus{phase:"ready".into(),version:Some(update.version.clone()),notes:update.body.clone(),..Default::default()};
        *state.pending.lock().map_err(|e|e.to_string())?=Some(update);
        publish(app,&state,ready);
        if let Err(reason)=install(app,&state) {
            let mut value=status(&state);value.phase="ready".into();value.deferred=Some(reason);publish(app,&state,value);
        }
        Ok(())
    };
    if let Err(error)=restore(){failure(app,&state,error);}
}
#[tauri::command]
pub fn updater_status(state:State<SoftwareUpdater>)->UpdateStatus {status(&state)}

#[tauri::command]
pub async fn updater_check(app:AppHandle,state:State<'_,SoftwareUpdater>)->Result<UpdateStatus,String> {
    if state.busy.compare_exchange(false,true,Ordering::AcqRel,Ordering::Acquire).is_err(){return Ok(status(&state));}
    let _busy=Busy(&state.busy);
    if status(&state).phase=="ready" {return Ok(status(&state));}
    publish(&app,&state,UpdateStatus{phase:"checking".into(),..Default::default()});
    let operation=async {
        let update=app.updater_builder().timeout(Duration::from_secs(60)).build().map_err(|e|e.to_string())?.check().await.map_err(|_|"Update service unavailable. Check your connection and try again. Your installed app still works.".to_string())?;
        let Some(update)=update else {publish(&app,&state,UpdateStatus{phase:"current".into(),..Default::default()});return Ok::<(),String>(());};
        if !trusted_package(update.download_url.as_str()){return Err("Update has an unexpected download source.".into());}
        let mut value=UpdateStatus{phase:"downloading".into(),version:Some(update.version.clone()),notes:update.body.clone(),..Default::default()};publish(&app,&state,value.clone());
        let mut last_progress=std::time::Instant::now()-Duration::from_secs(1);
        let bytes=update.download(|chunk,total|{value.downloaded+=chunk as u64;value.total=total;if last_progress.elapsed()>=Duration::from_millis(150){publish(&app,&state,value.clone());last_progress=std::time::Instant::now();}},||{}).await.map_err(|_|"Update download or signature verification failed. You can retry without affecting your flight.".to_string())?;
        if bytes.len()>256*1024*1024{return Err("Downloaded update exceeds the size limit.".into());}
        let (package,manifest)=cache_paths(&app)?;
        atomic_write(&package,&bytes)?;atomic_write(&manifest,&serde_json::to_vec(&update.raw_json).map_err(|e|e.to_string())?)?;
        *state.pending.lock().map_err(|e|e.to_string())?=Some(update);
        value.phase="ready".into();value.downloaded=bytes.len() as u64;publish(&app,&state,value);Ok(())
    }.await;
    if let Err(error)=operation {failure(&app,&state,error.clone());return Err(error);}
    Ok(status(&state))
}
#[tauri::command]
pub fn updater_install(app:AppHandle,state:State<SoftwareUpdater>)->Result<(),String> {
    match install(&app,&state) {Ok(())=>Ok(()),Err(reason)=>{let mut value=status(&state);value.phase="error".into();value.error=Some(reason.clone());value.deferred=Some(reason.clone());publish(&app,&state,value);Err(reason)}}
}
#[cfg(test)] mod tests {
    use super::*;
    #[test] fn only_https_release_downloads_from_the_configured_repo_are_accepted() {
        assert!(trusted_package(&format!("https://github.com/{}/releases/download/v1.0.0/app.exe",repository())));
        for value in ["http://github.com/aorly/OpenSim-Acars/releases/download/v1/app.exe","https://evil.example/app.exe","https://github.com/other/repo/releases/download/v1/app.exe","https://github.com@evil.example/aorly/OpenSim-Acars/releases/download/v1/app.exe"] {assert!(!trusted_package(value));}
    }
}

#[cfg(test)] mod signature_tests {
    #[test] fn signed_fixture_verifies_and_modified_bytes_are_rejected() {
        let key=minisign_verify::PublicKey::decode(include_str!("../../tests/fixtures/updater-public.pub")).unwrap();
        let signature=minisign_verify::Signature::decode(include_str!("../../tests/fixtures/updater-signature.minisig")).unwrap();
        let bytes=include_bytes!("../../tests/fixtures/updater-payload.txt");key.verify(bytes,&signature,false).unwrap();
        let mut tampered=bytes.to_vec();tampered[0]^=1;assert!(key.verify(&tampered,&signature,false).is_err());
        assert!(signature.trusted_comment().contains("0.0.0"));
    }
}
