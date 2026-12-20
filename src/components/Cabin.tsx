import {useState} from "react";
import type {CabinRecord} from "../engine/flightEngine";
import type {FlightPhase,CabinLayout} from "../types/acars";
import "../styles/cabin.css";

const groups=["Economy","Premium economy","Business","First"];
function duration(ms:number) {
  const sec=Math.floor(ms/1000);
  return sec<60?sec+"s":sec<3600?Math.floor(sec/60)+"m "+sec%60+"s":Math.floor(sec/3600)+"h "+Math.floor(sec/60)%60+"m";
}
function Exposure({label,value,known,total,source}:{label:string;value:number;known:number;total:number;source:string}){
  return <section><span>{label}</span><strong>{known?duration(value):"Unknown"}</strong>
    <div className="cabin-meter"><i style={{width:(total?100*value/total:0)+"%"}}/><i style={{width:(total?100*(known-value)/total:0)+"%"}}/></div>
    <small>{source} · {total?Math.round(100*known/total)+"% coverage":"Awaiting flight"}</small></section>
}
function impression(c:CabinRecord,group:string,rate:number|null){
  if(c.air<30000||c.rideKnown<c.air*.5)return "Waiting for more ride data.";
  const rough=c.rough/c.rideKnown,off=c.signKnown>=c.air*.5?c.off/c.signKnown:null;
  const ride=rough>.08?"There were frequent bumps.":rough>.01?"We felt a few bumps.":"It felt mostly smooth.";
  const service=c.service>=1200000?"We had time for service.":c.service>0?"We saw a little service.":"";
  const mobility=off===null?"":off>.45?"We had room in the schedule to stretch.":"The sign stayed on for much of the flight.";
  const arrival=rate===null?"":Math.abs(rate)>400?"We really felt the landing.":Math.abs(rate)<180?"The arrival felt gentle.":"We felt the wheels touch down.";
  const phrases=group==="First"?[arrival,service,ride]:group==="Business"?[service,ride,arrival]:group==="Premium economy"?[mobility,ride,arrival]:[ride,mobility,arrival];
  const perspective=group==="First"?(c.service>=1200000?"We had time to unwind after service.":c.service>0?"We were hoping for a longer stretch of quiet service.":""):
    group==="Business"?(rough>.04?"Working through those bumps was tricky.":"We could settle in and work."):
    group==="Premium economy"?(off===null?"":off>.45?"Getting up between stretches felt easy.":"We would have liked more time to move around."):"";
  return [perspective,...phrases.filter(Boolean).slice(0,2),arrival].filter((v,i,a)=>v&&a.indexOf(v)===i).join(" ");
}

export function Cabin({layout,record:c,pax,phase,tail,scope,rate,live,active,sign,demo}:{
 layout?:CabinLayout|null;record?:CabinRecord;pax:number|null;phase:FlightPhase;tail?:string;scope:string;rate:number|null;
 live:boolean;active:boolean;sign:boolean|null;demo:boolean;
}){
 const key="opensim_cabin_v1:"+scope+":"+tail;
 const [manual,setClasses]=useState<string[]>(()=>{try{const saved=JSON.parse(localStorage.getItem(key)??"[]");return groups.filter(g=>Array.isArray(saved)&&saved.includes(g))}catch{return []}});
 const [temporary,setTemporary]=useState(false);
 const fitted=layout?.source==="subfleet"&&Array.isArray(layout.classes)
    ?layout.classes.filter(row=>typeof row?.name==="string"&&row.name.trim()&&Number.isSafeInteger(row.seats)&&row.seats>0):[];
 const cargoOnly=layout?.source==="subfleet"&&layout.cargo_only===true&&!fitted.length;
 const classes=fitted.length?fitted.map(row=>row.name):manual;
 const arrival=["taxi_in","shutdown"].includes(phase);
 const count=arrival?c?.exited:c?.boarded;
 const service=Math.min(100,Math.floor((c?.service??0)/12000));
 const rideStatus=active&&live&&!arrival ? c?.rideState==="bumpy"?" · Detected now":
   c?.rideState==="monitoring"?" · Monitoring for sustained calm":
   c?.rideState==="unknown"?" · Reading unavailable":"" : "";
 const status=service===100?"Complete":!active&&c||arrival||phase==="landing"?"Closed":!live?"Waiting for data":phase==="cruise"&&sign===false&&c?.serving?"In progress":service?"Paused":"Standby";
 return <main className="cabin-page">
  <header><div><h2>Cabin {demo?"· Demo":""}</h2><span>{tail} · {active?live?"Tracking":"Tracking interrupted":c?"Recorded flight":"Start tracking to record cabin activity"}</span></div>
    <b>Seatbelt sign · {sign===null?"Unknown":sign?"On":"Off"}</b></header>
  {cargoOnly?<section><h3>Freighter · {tail}</h3><p>The airline lists cargo capacity only for this aircraft.</p>{!!pax&&<p>Passenger count conflicts with the configured layout. Check dispatch.</p>}</section>:<>
  {fitted.length>0&&<section aria-label="Airline cabin layout">
    <strong>{tail} · {fitted.reduce((total,row)=>total+row.seats,0)} configured seats</strong>
    <div className="cabin-classes">{fitted.map(row=><span key={row.name}>{row.name} <b>{row.seats}</b></span>)}</div>
    <small>Airline subfleet · seat capacity</small>
  </section>}
  {pax===0?<section>No passengers on the dispatch loadsheet.</section>:<>
  <div className="cabin-strip">
   <div><span>Planned passengers</span><strong>{pax??"Unknown"}</strong></div>
   <div><span>GSX · {arrival?"deboarded":"boarded"}</span><strong>{count??"Unknown"}</strong>{count!=null&&!!pax&&<progress value={Math.min(count,pax)} max={pax} aria-label="GSX passenger progress"/>}</div>
   <div><span>Recorded airborne time</span><strong>{duration(c?.air??0)}</strong></div>
  </div>
  <div className="cabin-grid">
    <Exposure label="Sign off" value={c?.off??0} known={c?.signKnown??0} total={c?.air??0} source="Simulator"/>
    <Exposure label="Bumpy air" value={c?.rough??0} known={c?.rideKnown??0} total={c?.air??0} source={"G-force estimate"+rideStatus}/>
    <section><span>Service · simulated</span><strong>{service}%</strong><progress value={service} max={100} aria-label="Simulated service"/><small>{status} · 20 smooth cruise minutes with sign off</small></section>
  </div>
  <div className="cabin-body">
    <section><h3>Passenger impressions</h3><span>Simulated from recorded conditions · no effect on flight score</span>
      {!fitted.length&&tail&&<details><summary>Manual layout · {classes.length?classes.join(", "):"Confirm classes"}</summary>
       <p>Choose only the classes fitted to {tail}. {temporary?"Saved for this view only.":"Stored on this device."}</p>
       {groups.map(g=><label key={g}><input type="checkbox" checked={classes.includes(g)} onChange={()=>{const next=classes.includes(g)?classes.filter(v=>v!==g):[...classes,g];setClasses(next);try{localStorage.setItem(key,JSON.stringify(next))}catch{setTemporary(true)}}}/>{g}</label>)}</details>}
      {(classes.length?classes:["Whole cabin"]).map(group=><article key={group}><b>{group}</b><p>{c?impression(c,group,rate):"Waiting for flight data."}</p></article>)}
    </section>
    <section><h3>Cabin events</h3><span>UTC · visual cues and recorded changes</span>
     {c?.events.length?[...c.events].reverse().map(({at,text},i)=><p key={at+"-"+i}><time>{new Date(at).toISOString().slice(11,19)}</time>{text}</p>):<p>No events yet.</p>}
    </section>
  </div></>}</>}
 </main>
}
