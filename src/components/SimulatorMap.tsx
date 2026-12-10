import {useEffect,useRef,useState} from "react";
import {invoke} from "@tauri-apps/api/core";
import {GroundLayer} from "./SimulatorGroundLayer";
import type {SimSnapshot} from "../types/acars";

type Position={lat:number;lon:number};
type Facility=Position&{ident:string;kind:"airport"|"VOR"|"NDB"|"fix"};
type LocalView={points:Facility[];source:string;cycle:string|null;center:[number,number]};
const ranges=[.125,.25,.5,1,2,5,10,20,40,80];
const sources=["auto","local","scenery","ground"] as const;
type Source=typeof sources[number];
function savedSource():Source{
  const saved=localStorage.getItem("sim-map-source");
  return sources.find(value=>value===saved)??"auto";
}
function savedCenter():Position|null{
  try{const p=JSON.parse(localStorage.getItem("sim-map-position")??"null");return Number.isFinite(p?.lat)&&Number.isFinite(p?.lon)?p:null;}catch{return null;}
}
export function SimulatorMap({sim,track,demo}:{sim:SimSnapshot;track:[number,number][];demo:boolean}){
  const [source,setSource]=useState<Source>(savedSource);
  const [selected,setSelected]=useState<Facility|null>(null);
  const [pan,setPan]=useState<Position|null>(null);
  const [last,setLast]=useState(savedCenter);
  const [search,setSearch]=useState("");
  const [searchError,setSearchError]=useState("");
  const [chosenRange,setRange]=useState<number|null>(null);
  const [refresh,setRefresh]=useState(0);
  const [native,setNative]=useState<Facility[]>([]);
  const [fixes,setFixes]=useState<Facility[]>([]);
  const [simPending,setSimPending]=useState(true);
  const [local,setLocal]=useState<LocalView|null>(null);
  const [error,setError]=useState("");
  const live=sim.connected&&!demo&&sim.simulator.toLowerCase().includes("msfs")&&Number.isFinite(sim.lat)&&Number.isFinite(sim.lon);
  const radius=chosenRange??(live&&sim.on_ground?0.5:20);
  const center=pan??selected??(live?sim:last);
  const svg=useRef<SVGSVGElement>(null);
  const drag=useRef<{x:number;y:number;lat:number;lon:number;scale:number;id:number}|null>(null);
  const searchVersion=useRef(0);

  useEffect(()=>{
    const el=svg.current;if(!el)return;
    let delta=0,previous=0;
    const wheel=(e:WheelEvent)=>{
      if(!e.deltaY)return;
      e.preventDefault();
      if(e.timeStamp-previous>250||Math.sign(delta)!==Math.sign(e.deltaY))delta=0;
      previous=e.timeStamp;delta+=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?120:1);
      if(Math.abs(delta)<30)return;
      const direction=Math.sign(delta);delta=0;
      setRange(current=>ranges[Math.max(0,Math.min(ranges.length-1,ranges.indexOf(current??radius)+direction))]);
    };
    el.addEventListener("wheel",wheel,{passive:false});
    return ()=>el.removeEventListener("wheel",wheel);
  },[radius]);
  useEffect(()=>{
    if(!live||!(source==="auto"||source==="ground")){setNative([]);setFixes([]);setSimPending(false);return;}
    let active=true,timer:ReturnType<typeof setTimeout>;
    setSimPending(true);setFixes([]);
    async function read(){
      const [air,aids]=await Promise.allSettled([invoke<Facility[]>("nearby_sim_airports"),
        source==="auto"?invoke<Facility[]>("sim_navigation"):Promise.resolve([] as Facility[])]);
      if(!active)return;
      setNative(air.status==="fulfilled"?air.value:[]);setFixes(aids.status==="fulfilled"?aids.value:[]);setSimPending(false);
      timer=setTimeout(read,60000);
    }
    void read();return ()=>{active=false;clearTimeout(timer);};
  },[source,live,refresh]);
  const useLocal=source==="local"||source==="scenery"||(source==="auto"&&(!live||(!simPending&&!fixes.length)));
  const db=source==="scenery"?"scenery":"local";
  const lat=center?Math.round(center.lat*8)/8:null,lon=center?Math.round(center.lon*8)/8:null;
  useEffect(()=>{
    const id=++searchVersion.current;
    setSearchError("");
    return ()=>{if(searchVersion.current===id)searchVersion.current++;};
  },[source]);
  useEffect(()=>{
    setLocal(null);setError("");if(!useLocal||lat===null||lon===null)return;
    let active=true;
    const timer=setTimeout(()=>{invoke<LocalView>("local_navigation",{path:localStorage.getItem("lnm-db-path"),choice:db,lat,lon,radius:radius*1.6+10,ident:null})
      .then(result=>{if(active)setLocal(result)},err=>{if(active)setError(String(err))});},120);
    return ()=>{active=false;clearTimeout(timer);};
  },[useLocal,db,lat,lon,radius,refresh]);
  useEffect(()=>{
    if(live&&lat!==null&&lon!==null&&!pan&&!selected){const p={lat:sim.lat,lon:sim.lon};setLast(p);localStorage.setItem("sim-map-position",JSON.stringify(p));}
  },[live,lat,lon]);
  const facilities=useLocal&&local?local.points:[...native,...fixes];
  const airports=facilities.filter(f=>f.kind==="airport");
  function project(lon:number,lat:number){
    const c=center??{lat:0,lon:0},east=((lon-c.lon+540)%360-180)*60*Math.cos(c.lat*Math.PI/180),north=(lat-c.lat)*60;
    return {x:320+east/radius*210,y:220-north/radius*210,distance:Math.hypot(east,north)};
  }
  const visible=center?facilities.map(a=>({...a,...project(a.lon,a.lat)})).filter(a=>a.x>=0&&a.x<=640&&a.y>=0&&a.y<=440).sort((a,b)=>a.distance-b.distance):[];
  const nearest=airports.map(a=>({a,d:project(a.lon,a.lat).distance})).filter(p=>p.d<=8).sort((a,b)=>a.d-b.d)[0]?.a;
  const ground=selected??nearest;
  const own=live?project(sim.lon,sim.lat):null;
  const path=track.map(([lon,lat])=>project(lon,lat)).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)).map(p=>p.x+','+p.y).join(' ');
  const caption=useLocal&&local?["Little Navmap",local.source,local.cycle?"AIRAC "+local.cycle:null].filter(Boolean).join(" · "):
    live&&source==="auto"&&fixes.length?"MSFS navigation database":live&&native.length?"MSFS airport scenery":simPending&&live?"Reading MSFS navigation…":useLocal?"Local navigation":"Simulator scenery";
  async function findAirport(e:React.FormEvent){
    e.preventDefault();const ident=search.trim().toUpperCase(),version=++searchVersion.current;setSearchError("");
    let match=airports.find(a=>a.ident===ident);
    if(!match&&useLocal){
      try{const v=await invoke<LocalView>("local_navigation",{path:localStorage.getItem("lnm-db-path"),choice:db,lat:null,lon:null,radius:2,ident});match={ident,kind:"airport",lat:v.center[0],lon:v.center[1]};}
      catch(err){if(searchVersion.current===version)setSearchError(String(err));return;}
    }
    if(version!==searchVersion.current)return;
    if(!match){setSearchError("Airport outside the nearby simulator facilities.");return;}
    setSelected(match);setPan(null);setRange(2);
  }
  return <section className="sim-map-beta"><header><div><h2>Simulator map β</h2><small>{caption} · north up</small></div>
    <label>Navigation source <select value={source} onChange={e=>{const s=e.target.value as Source;setSource(s);localStorage.setItem("sim-map-source",s);setSelected(null);setLocal(null);setFixes([]);setSimPending(true);}}>
      <option value="auto">Automatic · MSFS first</option><option value="local">Little Navmap · navigation</option><option value="scenery">Little Navmap · simulator database</option><option value="ground">Simulator scenery only</option></select></label>
    <form onSubmit={findAirport}><input aria-label="Airport ICAO" placeholder="Airport ICAO" value={search} maxLength={8} size={8} onChange={e=>setSearch(e.target.value)}/><button disabled={!search.trim()}>Go</button></form>
    <button className="efb-pill-btn" disabled={!live||(!pan&&!selected)} onClick={()=>{setPan(null);setSelected(null);}}>Follow aircraft</button>
    <label>Range <select value={radius} onChange={e=>setRange(Number(e.target.value))}>{ranges.map(n=><option key={n} value={n}>{n} NM</option>)}</select></label>
    <button className="efb-pill-btn" onClick={()=>setRefresh(n=>n+1)}>Refresh</button></header>
    <svg ref={svg} style={{touchAction:"none",userSelect:"none",cursor:"grab"}}
      onPointerDown={e=>{
        if(!center||!e.isPrimary||e.button!==0)return;
        const scale=e.currentTarget.getScreenCTM()?.a;if(!scale)return;
        drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,lat:center.lat,lon:center.lon,scale:radius/(210*60*scale)};
        e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.style.cursor="grabbing";
      }}
      onPointerMove={e=>{
        const d=drag.current;if(!d||d.id!==e.pointerId)return;
        const lat=Math.max(-85,Math.min(85,d.lat+(e.clientY-d.y)*d.scale));
        const lon=d.lon-(e.clientX-d.x)*d.scale/Math.max(.01,Math.cos(d.lat*Math.PI/180));
        setPan({lat,lon:((lon+540)%360+360)%360-180});
      }}
      onLostPointerCapture={e=>{drag.current=null;e.currentTarget.style.cursor="grab";}}
      viewBox="0 0 640 440" role="img" aria-label="Aircraft, airport layout and navigation aids">
      <text x="320" y="12" textAnchor="middle" fill="currentColor">N</text>
      {ground&&center&&<GroundLayer key={ground.ident} airport={ground.ident} database={useLocal&&local?db:null} live={live} range={radius} refresh={refresh} project={project}/>}
      {live&&<polyline points={path} fill="none" stroke="#52baca" strokeWidth="2"/>}
      {visible.filter(a=>a.kind!=="airport"||a.ident!==ground?.ident).slice(0,180).map((a,i)=><g key={a.kind+a.ident+i}><title>{a.ident} · {a.kind}</title>{a.kind==="fix"?<path d={`M${a.x} ${a.y-3}l3 5h-6z`} fill="none" stroke="#9e8dd6"/>:<circle cx={a.x} cy={a.y} r="3" fill={a.kind==="airport"?"currentColor":"#5aaabb"}/>}
      {i<22&&<text x={a.x+5} y={a.y-4} fill="currentColor" fontSize="9">{a.ident}</text>}</g>)}
      {own&&<path d="M0 -10 L6 8 L0 5 L-6 8 Z" transform={`translate(${own.x} ${own.y}) rotate(${sim.heading_true||0})`} fill="#ffbf46" stroke="#28222d"/>}
    </svg><p role="status">{searchError||error||(!center?"Enter an airport ICAO to browse your local database.":!live&&source==="ground"?"Connect MSFS for simulator scenery.":ground?.ident??caption)}</p></section>;
}
