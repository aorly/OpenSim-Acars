import {useState} from "react";
import {invoke} from "@tauri-apps/api/core";
export function LocalDatabaseSettings(){
 const [path,setPath]=useState(()=>localStorage.getItem("lnm-db-path")??"");
 const [status,setStatus]=useState(""),[busy,setBusy]=useState(false);
 async function apply(){
   setBusy(true);setStatus("");
   const value=path.trim().replace(/^"|"$/g,"");
   try{
     const db=await invoke<{provider:string;cycle:string|null}>("local_catalog",{choice:"local",icao:null,path:value||null});
     if(value)localStorage.setItem("lnm-db-path",value);else localStorage.removeItem("lnm-db-path");
     setPath(value);setStatus([db.provider,db.cycle&&"AIRAC "+db.cycle,"Path saved"].filter(Boolean).join(" · "));
     window.dispatchEvent(new Event("opensim:nav-source"));
   }catch(e){setStatus(String(e));}finally{setBusy(false);}
 }
 return <div className="field"><label htmlFor="lnm-path">Little Navmap database path</label>
 <input id="lnm-path" disabled={busy} value={path} placeholder="Automatic · Little Navmap profile" onChange={e=>{setPath(e.target.value);setStatus("");}}/>
 <small>Enter the database folder or a .sqlite file. Leave blank for automatic discovery.</small>
 <button type="button" className="btn btn-secondary" disabled={busy} onClick={apply}>{busy?"Checking…":"Check and save path"}</button><small role="status">{status}</small></div>;
}
