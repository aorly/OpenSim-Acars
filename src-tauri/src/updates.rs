//! Signed updater. Installation is always gated natively, including recovery after a restart.
use std::{fs, path::PathBuf, sync::{Mutex, atomic::{AtomicBool,Ordering}}, time::Duration};
use serde::Serialize;
use tauri::{AppHandle,Emitter,Manager,State};
use tauri_plugin_updater::{Update,UpdaterExt};
use crate::{AppState,flight::FlightJournal};

#[derive(Clone,Serialize,Default)]
#[serde(rename_all="camelCase")]
pub struct UpdateStatus {
    pub beta:bool,
    pub phase:String,pub version:Option<String>,pub notes:Option<String>,pub downloaded:u64,
    pub total:Option<u64>,pub error:Option<String>,pub deferred:Option<String>,
}
pub struct SoftwareUpdater {
    beta:AtomicBool,
    status:Mutex<UpdateStatus>,pending:Mutex<Option<Update>>,busy:AtomicBool,
}
impl Default for SoftwareUpdater {
    fn default()->Self {Self{beta:AtomicBool::new(false),status:Mutex::new(UpdateStatus{phase:"idle".into(),..Default::default()}),pending:Mutex::new(None),busy:AtomicBool::new(false)}}
}
struct Busy<'a>(&'a AtomicBool);
impl Drop for Busy<'_> {fn drop(&mut self){self.0.store(false,Ordering::Release);}}
fn status(state:&SoftwareUpdater)->UpdateStatus {state.status.lock().unwrap_or_else(|e|e.into_inner()).clone()}
fn publish(app:&AppHandle,state:&SoftwareUpdater,mut value:UpdateStatus) {
    value.beta=state.beta.load(Ordering::Acquire);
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
        state.beta.store(opted_in(&preference(app)?),Ordering::Release);
        publish(app,&state,status(&state));
        let (package,manifest)=cache_paths(app)?;
        if !manifest.exists(){return Ok(());}
        if fs::metadata(&manifest).map_err(|e|e.to_string())?.len()>256*1024{return Err("Saved update metadata is invalid.".into());}
        let raw:serde_json::Value=serde_json::from_slice(&fs::read(&manifest).map_err(|e|e.to_string())?).map_err(|_|"Saved update metadata is invalid.")?;
        let updater=app.updater().map_err(|e|e.to_string())?;
        let Some(update)=updater.restore_update(raw).map_err(|e|e.to_string())?else{
            let _=fs::remove_file(package);let _=fs::remove_file(manifest);return Ok(());
        };
        let version = Version::parse(&update.version).map_err(|_| "Invalid saved version.")?;
        if !permitted(&version,state.beta.load(Ordering::Acquire)) {
            let _=fs::remove_file(manifest);
            let _=fs::remove_file(package);
            return Ok(());
        }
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
    if matches!(status(&state).phase.as_str(),"ready"|"installing") {return Ok(status(&state));}
    publish(&app,&state,UpdateStatus{phase:"checking".into(),..Default::default()});
    let operation=async {
        let update=channel_update(&app,state.beta.load(Ordering::Acquire)).await?;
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
    let _busy=lock_operation(&state)?;
    if status(&state).phase=="installing" { return Err("Installation already started.".into()); }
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

use semver::Version;

fn preference(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_config_dir().map(|p| p.join("update-channel")).map_err(|e| e.to_string())
}

fn opted_in(path: &std::path::Path) -> bool {
    fs::read(path).is_ok_and(|bytes| bytes == b"beta")
}

fn permitted(version: &Version, beta: bool) -> bool {
    version.build.is_empty() && (version.pre.is_empty() ||
        (beta && version.pre.as_str().strip_prefix("beta.")
            .is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))))
}

fn newest(releases: &[serde_json::Value]) -> Option<Version> {
    releases.iter().filter_map(|r| {
        if r["draft"].as_bool()? { return None; }
        let version = Version::parse(r["tag_name"].as_str()?.strip_prefix('v')?).ok()?;
        if !permitted(&version, true) || r["prerelease"].as_bool()? == version.pre.is_empty() {
            return None;
        }
        let assets = r["assets"].as_array()?;
        if !assets.iter().any(|a| a["name"] == "latest.json" && a["state"] == "uploaded") {
            return None;
        }
        Some(version)
    }).max()
}

async fn channel_update(app: &AppHandle, beta: bool) -> Result<Option<Update>, String> {
    let mut builder = app.updater_builder().timeout(Duration::from_secs(60));
    let unavailable = "Could not check for updates. Try again later.";
    let mut expected = None;
    if beta {
        let releases = reqwest::Client::builder().user_agent("OpenSim-ACARS")
            .timeout(Duration::from_secs(20)).build().map_err(|_| unavailable)?
            .get(format!("https://api.github.com/repos/{}/releases?per_page=50", repository()))
            .send().await.and_then(|r| r.error_for_status()).map_err(|_| unavailable)?
            .json::<Vec<serde_json::Value>>().await.map_err(|_| unavailable)?;
        let version = newest(&releases).ok_or(unavailable)?;
        if version <= app.package_info().version { return Ok(None); }
        let url = format!("https://github.com/{}/releases/download/v{version}/latest.json", repository());
        builder = builder.endpoints(vec![url.parse().map_err(|_| unavailable)?]).map_err(|_| unavailable)?;
        expected = Some(version);
    }
    let update = builder.build().map_err(|_| unavailable)?.check().await.map_err(|_| unavailable)?;
    if let Some(item) = &update {
        let version = Version::parse(&item.version).map_err(|_| unavailable)?;
        if !permitted(&version, beta) || expected.is_some_and(|v| v != version) {
            return Err("Update manifest does not match the selected channel.".into());
        }
    } else if expected.is_some() {
        return Err(unavailable.into());
    }
    Ok(update)
}

fn lock_operation(state: &SoftwareUpdater) -> Result<Busy<'_>, String> {
    state.busy.compare_exchange(false,true,Ordering::AcqRel,Ordering::Acquire)
        .map_err(|_| "An update is in progress. Try again shortly.")?;
    Ok(Busy(&state.busy))
}

#[tauri::command]
pub fn updater_set_beta(app: AppHandle, state: State<SoftwareUpdater>, beta: bool) -> Result<UpdateStatus, String> {
    let _busy = lock_operation(&state)?;
    if status(&state).phase == "installing" { return Err("Installation already started.".into()); }
    if beta == state.beta.load(Ordering::Acquire) { return Ok(status(&state)); }
    let (package, manifest) = cache_paths(&app)?;
    let mut pending = state.pending.lock().map_err(|e| e.to_string())?;
    atomic_write(&preference(&app)?, if beta { b"beta" } else { b"stable" })?;
    state.beta.store(beta, Ordering::Release);
    *pending = None;
    drop(pending);
    // Startup independently validates the saved preference even if cleanup failed.
    let _ = fs::remove_file(manifest);
    let _ = fs::remove_file(package);
    publish(&app, &state, UpdateStatus { phase:"idle".into(), ..Default::default() });
    Ok(status(&state))
}

#[cfg(test)]
mod channel_tests {
    use super::*;
    use serde_json::json;
    fn release(tag: &str, pre: bool) -> serde_json::Value {
        json!({"tag_name":tag,"prerelease":pre,"draft":false,"assets":[{"name":"latest.json","state":"uploaded"}]})
    }
    #[test]
    fn channels_reject_unrelated_and_unpublished_builds() {
        let mut draft = release("v8.0.0-beta.1",true);
        draft["draft"] = json!(true);
        let mut incomplete = release("v9.0.0-beta.2",true);
        incomplete["assets"] = json!([]);
        let mut feed = vec![release("v0.3.2",false),release("v0.3.3-beta.10",true),
            release("v0.3.3-beta.2",true),draft,incomplete,release("v9.0.0",true),
            release("v9.0.0-rc.1",true),release("v9.0.0-beta.2",false),release("beta-simulator-map-54ddfce",true)];
        let chosen = newest(&feed).unwrap();
        assert_eq!(chosen.to_string(),"0.3.3-beta.10");
        assert!(!permitted(&chosen,false));
        feed.push(release("v0.3.3",false));
        let stable = newest(&feed).unwrap();
        assert!(stable > chosen && permitted(&stable,false) && permitted(&stable,true));
    }
    #[test]
    fn channel_is_opt_in_across_restarts() {
        let dir = std::env::temp_dir().join(format!("acars-{}-channel-test",std::process::id()));
        let path = dir.join("channel");
        assert!(!opted_in(&path));
        atomic_write(&path,b"beta").unwrap();
        assert!(opted_in(&path));
        atomic_write(&path,b"stable").unwrap();
        assert!(!opted_in(&path));
        fs::remove_file(path).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
