import {useEffect,useRef,useState} from "react";
import {RefreshCw,X,Activity} from "lucide-react";
import {contactAge} from "../services/workspaceGuidance";
import type {SimSnapshot} from "../types/acars";
import type {MetarEntry} from "../services/metarService";
export interface SiteContact {success:number|null;failed:boolean}
export interface MapContact {state:"unopened"|"loading"|"ready"|"error";success:number|null}
export function ConnectionHealth({sim,lastSample,site,map,metars,demo,busy,onSite,onWeather,onMap,onClose}:{sim:SimSnapshot;lastSample:number|null;site:SiteContact;map:MapContact;metars:MetarEntry[];demo:boolean;busy:boolean;onSite:()=>void;onWeather:()=>Promise<void>;onMap:()=>void;onClose:()=>void}){
 const closeRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;closeRef.current?.focus();return()=>{if(previous?.isConnected)previous.focus();};},[]);
 const [now,setNow]=useState(Date.now());
 const [wxBusy,setWxBusy]=useState(false);
 useEffect(()=>{const id=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(id);},[]);
 const fresh=lastSample!==null&&now-lastSample<10000;
 const fetched=metars.filter(m=>m.raw&&m.source!=="unavailable").map(m=>Date.parse(m.fetchedAt)).filter(Number.isFinite);
 const wxTime=fetched.length?Math.max(...fetched):null;
 const rows=[
 {name:"Simulator",value:demo?"Demo readings":!sim.connected?"Disconnected":fresh?"Receiving telemetry":"Telemetry stale",detail:`Last sample: ${contactAge(lastSample,now)}. Simulator polling retries automatically.`},
 {name:"Aircraft profile",value:sim.connected||demo?sim.aircraft_profile_id||"Profile not reported":"Waiting for simulator",detail:sim.lvar_diagnostics?`${sim.lvar_diagnostics.source} · ${sim.lvar_diagnostics.configured_count} configured readings. Availability varies by aircraft.`:"Add-on readings unavailable; standard telemetry may still be available."},
 {name:"Airline site",value:demo?"Demo service":site.failed?"Last dispatch check failed":site.success?"Dispatch received":"Not checked",detail:`Last successful dispatch contact: ${contactAge(site.success,now)}`,action:onSite,disabled:busy},
 {name:"Weather",value:wxTime?`${fetched.length} saved report${fetched.length===1?"":"s"}`:"No reports received",detail:`Latest retrieval/import: ${contactAge(wxTime,now)}. Report observation time is shown in Briefing.`,action:()=>{setWxBusy(true);Promise.resolve(onWeather()).finally(()=>setWxBusy(false));},disabled:wxBusy},
 {name:"Map",value:map.state==="unopened"?"Not opened":map.state==="loading"?"Loading tiles":map.state==="error"?"Map resource failed":"Tiles received",detail:`Last tile received: ${contactAge(map.success,now)}. This does not confirm full coverage.`,action:onMap,disabled:false}
 ];
 return <aside className="connection-health" aria-label="Connection health" onKeyDown={event=>{if(event.key==="Escape"){event.stopPropagation();onClose();}}}><header><h2><Activity size={18}/>Connection health</h2><button type="button" className="icon-btn" ref={closeRef} onClick={onClose} aria-label="Close connection health"><X size={18}/></button></header>{rows.map(row=><section key={row.name}><div><strong>{row.name}</strong><span>{row.value}</span></div><p>{row.detail}</p>{row.action&&<button type="button" className="efb-pill-btn" disabled={row.disabled} onClick={row.action}><RefreshCw size={14}/>Retry {row.name==="Airline site"?"dispatch":row.name.toLowerCase()}</button>}</section>)}</aside>;
}
