import {useEffect,useState} from "react";
import {Download,RefreshCw,RotateCcw} from "lucide-react";
import {initialUpdateStatus,updateProgress,type SoftwareUpdateStatus} from "../services/softwareUpdates";

export function useSoftwareUpdates() {
  const [status,setStatus]=useState<SoftwareUpdateStatus>(initialUpdateStatus);
  const desktop=typeof window!=="undefined"&&"__TAURI_INTERNALS__" in window;
  async function check() {
    if(!desktop)return;
    try {const {invoke}=await import("@tauri-apps/api/core");setStatus(await invoke<SoftwareUpdateStatus>("updater_check"));}
    catch(error) {setStatus(old=>({...old,phase:"error",error:error instanceof Error?error.message:String(error)}));}
  }
  const [saving,setSaving]=useState(false);
  const [channelError,setChannelError]=useState("");
  async function setBeta(beta:boolean) {
    if(!desktop || saving)return;
    setSaving(true);
    setChannelError("");
    try {
      const {invoke}=await import("@tauri-apps/api/core");
      setStatus(await invoke<SoftwareUpdateStatus>("updater_set_beta",{beta}));
      await check();
    } catch(error) {
      setChannelError("Channel unchanged. "+String(error));
    } finally {setSaving(false);}
  }
  async function install() {
    if(!desktop)return;
    try {const {invoke}=await import("@tauri-apps/api/core");await invoke("updater_install");}
    catch(error) {setStatus(old=>({...old,phase:"error",error:error instanceof Error?error.message:String(error)}));}
  }
  useEffect(()=>{
    if(!desktop)return;
    let disposed=false,unlisten:(()=>void)|undefined;
    const interval=window.setInterval(()=>void check(),6*60*60*1000);
    void(async()=>{
      const {listen}=await import("@tauri-apps/api/event");
      const stop=await listen<SoftwareUpdateStatus>("software-update-status",event=>{if(!disposed)setStatus(event.payload);});
      if(disposed){stop();return;}unlisten=stop;
      const {invoke}=await import("@tauri-apps/api/core");
      const current=await invoke<SoftwareUpdateStatus>("updater_status");if(disposed)return;setStatus(current);
      if(current.phase!=="ready"&&current.phase!=="installing")await check();
    })().catch(error=>{if(!disposed)setStatus(old=>({...old,phase:"error",error:String(error)}));});
    return()=>{disposed=true;window.clearInterval(interval);unlisten?.();};
  },[desktop]);
  return {status,desktop,check,install,setBeta,saving,channelError};
}
export type SoftwareUpdaterModel=ReturnType<typeof useSoftwareUpdates>;
export function SoftwareUpdateBanner({updater,blocked}:{updater:SoftwareUpdaterModel;blocked:boolean}) {
  const {status}=updater;
  if(!updater.desktop||!["downloading","ready","installing","error"].includes(status.phase))return null;
  const progress=updateProgress(status);
  return <section className="software-update" aria-label="Application update">
    <div className="software-update-copy"><strong aria-live="polite">{status.phase==="downloading"?`Downloading update ${status.version??""}`:status.phase==="ready"?`Update ${status.version??""} downloaded`:status.phase==="installing"?"Installing update":"Updates unavailable"}</strong>
      <p>{status.phase==="error"?status.error:status.phase==="ready"?(blocked?"Your update will wait until the flight is finished and submitted.":status.deferred??"Verified and saved. Installs on your next safe app restart."):status.phase==="installing"?"ACARS will reopen after installation.":"Downloading in the background. Your flight can continue."}</p>
      {status.phase==="downloading"&&<progress aria-label="Update download" value={progress??undefined} max={100}/>}</div>
    {status.phase==="ready"&&<button type="button" className="btn btn-primary" disabled={blocked} onClick={()=>void updater.install()}><RotateCcw size={15} aria-hidden="true"/>Restart &amp; install</button>}
    {status.phase==="error"&&<button type="button" className="btn btn-secondary" onClick={()=>void updater.check()}><RefreshCw size={15} aria-hidden="true"/>Retry</button>}
  </section>;
}
export function SoftwareUpdatePreferences({updater,version}:{updater:SoftwareUpdaterModel;version:string}) {
  const {status}=updater;
  const busy=updater.saving||["checking","downloading","installing"].includes(status.phase);
  return <section className="software-update-preferences" aria-labelledby="software-update-title">
    <h2 id="software-update-title"><Download size={17} aria-hidden="true"/>App updates</h2>
    <p>Version {version}. Signed updates download automatically and install on the next safe restart.</p>
    {updater.desktop ? <>
      <label className="update-channel">Update channel
        <select value={status.beta?"beta":"stable"} disabled={busy}
          aria-describedby="update-channel-help" onChange={event=>void updater.setBeta(event.target.value==="beta")}>
          <option value="stable">Stable</option>
          <option value="beta">Beta · early access</option>
        </select>
      </label>
      <p id="update-channel-help">{status.beta
        ?"Includes newer beta and stable builds. Beta features may be unfinished. Switch to Stable to wait for the next newer stable version."
        :"Recommended for regular flights. Choose Beta to receive early builds automatically. Switching channels checks for updates immediately."}</p>
      {updater.channelError&&<p role="alert">{updater.channelError}</p>}
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>void updater.check()}>
        <RefreshCw size={15} aria-hidden="true"/>{status.phase==="checking"?"Checking…":"Check for updates"}
      </button>
      {status.phase==="current"&&<span className="muted" role="status">No newer {status.beta?"beta or stable":"stable"} version available.</span>}
    </> : <p className="muted">Updates are available in the Windows app.</p>}
  </section>;
}
