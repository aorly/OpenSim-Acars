import {useEffect,useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import type {SimSnapshot} from "../types/acars";

type Airport={ident:string;lat:number;lon:number};

export function SimulatorMap({sim,track,demo}:{sim:SimSnapshot;track:[number,number][];demo:boolean}){
  const [radius,setRadius]=useState(40);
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
  function project(lon:number,lat:number){
    const east=((lon-sim.lon+540)%360-180)*60*Math.cos(sim.lat*Math.PI/180);
    const north=(lat-sim.lat)*60;
    return {x:320+east/radius*210,y:220-north/radius*210,distance:Math.hypot(east,north)};
  }
  const visible=airports.map(a=>({...a,...project(a.lon,a.lat)})).filter(a=>a.distance<=radius).sort((a,b)=>a.distance-b.distance);
  const path=track.map(([lon,lat])=>project(lon,lat)).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)).map(p=>p.x+','+p.y).join(' ');
  return <section className="sim-map-beta"><header><div><h2>Simulator map β</h2><small>MSFS facilities · north up</small></div>
    <label>Range <select value={radius} onChange={e=>setRadius(Number(e.target.value))}>{[5,10,20,40,80].map(n=><option key={n} value={n}>{n} NM</option>)}</select></label>
    <button className="efb-pill-btn" disabled={status==="Reading nearby airports…"} onClick={()=>setRefresh(n=>n+1)}>Refresh airports</button></header>
    <svg viewBox="0 0 640 440" role="img" aria-label={'Aircraft track and '+visible.length+' nearby simulator airports'}>
      {[105,210].map(r=><circle key={r} cx="320" cy="220" r={r} fill="none" stroke="currentColor" opacity=".23"/>)}
      <text x="320" y="12" textAnchor="middle" fill="currentColor">N</text>
      <polyline points={path} fill="none" stroke="#52baca" strokeWidth="2"/>
      {visible.map((a,i)=><g key={a.ident+'-'+i}><title>{a.ident} · {a.distance.toFixed(1)} NM</title><circle cx={a.x} cy={a.y} r="3" fill="currentColor"/>{i<12&&<text x={a.x+5} y={a.y-4} fill="currentColor" fontSize="11">{a.ident}</text>}</g>)}
      <path d="M0 -10 L6 8 L0 5 L-6 8 Z" transform={'translate(320 220) rotate('+(sim.heading_true||0)+')'} fill="#ffbf46" stroke="#28222d"/>
    </svg><p role="status">{status||visible.length+' airports in range'} · {sim.lat.toFixed(3)}°, {sim.lon.toFixed(3)}°</p></section>;
}
