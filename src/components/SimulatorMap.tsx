import {GroundLayer} from "./SimulatorGroundLayer";
import {useEffect,useRef,useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import type {SimSnapshot} from "../types/acars";

type Airport={ident:string;lat:number;lon:number};

export function SimulatorMap({sim,track,demo}:{sim:SimSnapshot;track:[number,number][];demo:boolean}){
  const [pan,setPan]=useState<{lat:number;lon:number}|null>(null);
  const drag=useRef<{x:number;y:number;lat:number;lon:number;scale:number;id:number}|null>(null);
  const [selected,setSelected]=useState("");
  const [chosenRange,setRadius]=useState<number|null>(null);
  const radius=chosenRange??(sim.on_ground?0.5:20);
  const [airports,setAirports]=useState<Airport[]>([]);
  const [status,setStatus]=useState("");
  const [refresh,setRefresh]=useState(0);
  const live=sim.connected&&!demo&&sim.simulator.toLowerCase().includes("msfs");
  useEffect(()=>{
    if(!live){setAirports([]);setStatus("");return;}
    let active=true;
    let timer:ReturnType<typeof setTimeout>;
    async function read(){
      setStatus("Reading nearby airports…");
      try {
        const result=await invoke<Airport[]>("nearby_sim_airports");
        if(active){setAirports(result);setStatus(result.length?"":"No nearby airports returned by MSFS.");}
      }catch(error){if(active){setAirports([]);setStatus(String(error));}}
      if(active)timer=setTimeout(read,60000);
    }
    void read();
    return ()=>{active=false;clearTimeout(timer);};
  },[live,refresh]);
  if(!live || !Number.isFinite(sim.lat)||!Number.isFinite(sim.lon))return <section className="sim-map-beta"><h2>Simulator map β</h2><p>Connect ACARS to a live MSFS flight to see its local airport map.</p></section>;
  const airport=airports.find(a=>a.ident===selected);
  const center=pan??airport??sim;
  function project(lon:number,lat:number){
    const east=((lon-center.lon+540)%360-180)*60*Math.cos(center.lat*Math.PI/180);
    const north=(lat-center.lat)*60;
    return {x:320+east/radius*210,y:220-north/radius*210,distance:Math.hypot(east,north)};
  }
  const visible=airports.map(a=>({...a,...project(a.lon,a.lat)})).filter(a=>a.distance<=radius).sort((a,b)=>a.distance-b.distance);
  const nearest=airports.map(a=>({a,d:project(a.lon,a.lat).distance})).filter(p=>p.d<=8).sort((a,b)=>a.d-b.d)[0]?.a;
  const ground=airport??nearest;
  const own=project(sim.lon,sim.lat);
  const path=track.map(([lon,lat])=>project(lon,lat)).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)).map(p=>p.x+','+p.y).join(' ');
  return <section className="sim-map-beta"><header><div><h2>Simulator map β</h2><small>MSFS facilities · north up</small></div>
    <label>Ground layout <select value={airport?.ident??""} onChange={e=>{setPan(null);setSelected(e.target.value);setRadius(e.target.value?2:null);}}>
      <option value="">Nearest airport</option>{airports.slice().sort((a,b)=>a.ident.localeCompare(b.ident)).map((a,i)=><option key={a.ident+i} value={a.ident}>{a.ident}</option>)}</select></label>
    <button className="efb-pill-btn" disabled={!pan&&!selected} onClick={()=>{setPan(null);setSelected("");}}>Follow aircraft</button>
    <label>Range <select value={radius} onChange={e=>setRadius(Number(e.target.value))}>{[.25,.5,1,2,5,10,20,40,80].map(n=><option key={n} value={n}>{n} NM</option>)}</select></label>
    <button className="efb-pill-btn" disabled={status==="Reading nearby airports…"} onClick={()=>setRefresh(n=>n+1)}>Refresh airports</button></header>
    <svg style={{touchAction:"none",userSelect:"none",cursor:"grab"}}
      onPointerDown={e=>{
        if(!e.isPrimary||e.button!==0)return;
        const scale=e.currentTarget.getScreenCTM()?.a;
        if(!scale)return;
        drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,lat:center.lat,lon:center.lon,scale:radius/(210*60*scale)};
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.style.cursor="grabbing";
      }}
      onPointerMove={e=>{
        const d=drag.current;
        if(!d||d.id!==e.pointerId)return;
        const lat=Math.max(-85,Math.min(85,d.lat+(e.clientY-d.y)*d.scale));
        const lon=d.lon-(e.clientX-d.x)*d.scale/Math.max(.01,Math.cos(d.lat*Math.PI/180));
        setPan({lat,lon:((lon+540)%360+360)%360-180});
      }}
      onLostPointerCapture={e=>{drag.current=null;e.currentTarget.style.cursor="grab";}}
      viewBox="0 0 640 440" role="img" aria-label={'Aircraft track and '+visible.length+' nearby simulator airports'}>
      <text x="320" y="12" textAnchor="middle" fill="currentColor">N</text>
      {ground&&<GroundLayer key={ground.ident} airport={ground.ident} range={radius} refresh={refresh} project={project}/>}
      <polyline points={path} fill="none" stroke="#52baca" strokeWidth="2"/>
      {visible.filter(a=>a!==undefined && a.ident!==ground?.ident).map((a,i)=><g key={a.ident+'-'+i}><title>{a.ident} · {a.distance.toFixed(1)} NM</title><circle cx={a.x} cy={a.y} r="3" fill="currentColor"/>{i<12&&<text x={a.x+5} y={a.y-4} fill="currentColor" fontSize="11">{a.ident}</text>}</g>)}
      <path d="M0 -10 L6 8 L0 5 L-6 8 Z" transform={'translate('+own.x+' '+own.y+') rotate('+(sim.heading_true||0)+')'} fill="#ffbf46" stroke="#28222d"/>
    </svg><p role="status">{ground?ground.ident+" · ":""}{status||visible.length+' airports in range'} · {sim.lat.toFixed(3)}°, {sim.lon.toFixed(3)}°</p></section>;
}
