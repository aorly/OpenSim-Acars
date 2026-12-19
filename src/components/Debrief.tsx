import {createContext,useContext,useEffect,useMemo,useState,type ReactNode} from "react";
import type {ActiveDispatch,DepartureMetrics,LandingMetrics,RecordingCheckpoint,RuleEvent} from "../types/acars";
import {configuration,alignment,attempts,burn,samples,transition,type Datum} from "../services/debrief";
import {archiveIndex,localReplay} from "../services/recordingArchive";
import "./debrief.css";

export type Review={departure?:DepartureMetrics|null;landing?:LandingMetrics|null;account?:string;id?:string;website?:()=>void};
const fmt=(n:number|null|undefined,u:string,d=0)=>n==null||!Number.isFinite(n)?"Not recorded":n.toFixed(d)+" "+u;
const utc=(t:number)=>new Date(t).toISOString().slice(11,19);
type Row=Datum&{offset?:number|null;along?:number|null};
const Cursor=createContext<{time:number|null;move:(time:number)=>void}|null>(null);
function LinkedPlots({children}:{children:ReactNode}){
 const [time,move]=useState<number|null>(null);
 return <Cursor.Provider value={{time,move}}><div className="db8-plots">{children}</div></Cursor.Provider>
}
function Plot({rows,field,label,go,mark,missed=false}:{rows:Row[];field:"agl"|"speed"|"offset";label:string;go:(time:number)=>void;mark?:number;missed?:boolean}){
 const linked=useContext(Cursor)!;
 const set=(i:number)=>linked.move(rows[i].time);
 const time=linked.time??rows[0]?.time;
 let pos=0,hi=rows.length-1;
 while(pos<hi){
   const mid=Math.ceil((pos+hi)/2);
   if(rows[mid].time<=time)pos=mid;else hi=mid-1;
 }
 const inRange=rows.length>0&&time>=rows[0].time&&time<=rows.at(-1)!.time&&time-rows[pos].time<=3000;
 const unit=field==="agl"?"ft":field==="offset"?"m":"kt";
 const chart=useMemo(()=>{
   const values=rows.flatMap(r=>r[field]==null?[]:[r[field]!]);
   const upper=Math.max(1,...values),lower=Math.min(0,...values);
   const max=field==="offset"?Math.max(5,upper,-lower):upper,min=field==="offset"?-max:lower;
   const y=(v:number)=>104-94*(v-min)/(max-min);
   const x=(t:number)=>10+480*(t-rows[0].time)/Math.max(1,rows.at(-1)!.time-rows[0].time);
   let path="",last=-Infinity;
   rows.forEach(r=>{const v=r[field];if(v==null){last=-Infinity;return}
     path+=(r.time-last>3000?"M":"L")+x(r.time).toFixed(2)+" "+y(v).toFixed(2);last=r.time});
   return {x,y,path,max,min,ok:values.length>1};
 },[rows,field]);
 if(!chart.ok)return <article><b>{label}</b><p>Not enough recorded samples.</p></article>;
 const row=rows[Math.min(pos,rows.length-1)];
 const choose=(x:number)=>{
   const t=rows[0].time+x*(rows.at(-1)!.time-rows[0].time);
   let i=0,end=rows.length-1;
   while(i<end){const mid=(i+end)>>1;if(rows[mid].time<t)i=mid+1;else end=mid}
   set(i);return i;
 };
 const at=(e:React.PointerEvent<SVGSVGElement>)=>{const box=e.currentTarget.getBoundingClientRect();return choose(((e.clientX-box.left)*500/box.width-10)/480)};
 return <article>
   <div><b>{label}</b><span>{inRange?fmt(row[field],unit,field==="offset"?1:0)+" · "+utc(row.time):"Outside selection"}</span></div>
   <svg viewBox="0 0 500 114" preserveAspectRatio="none" aria-label={label} onPointerMove={at} onPointerUp={e=>go(rows[at(e)].time)}>
     {[10,33,57,80,104].map(y=><path key={y} stroke="currentColor" opacity=".12" d={"M10 "+y+"h480"}/>)}
     {field==="offset"&&<path stroke="currentColor" strokeDasharray="5 5" d="M10 57h480"/>}
     <path d={chart.path} fill="none" stroke={missed?"#e47735":"var(--pilot-primary)"} strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>
     {mark!=null&&<path d={"M"+chart.x(mark)+" 6v102"} stroke="#e83151" strokeWidth="2"/>}
     {inRange&&<path d={"M"+chart.x(row.time)+" 6v102"} stroke="currentColor" opacity=".65"/>}
   </svg>
   <input type="range" min={0} max={rows.length-1} aria-label={label+" sample"} value={Math.min(pos,rows.length-1)} onChange={e=>set(+e.target.value)}/>
   <div><small>{fmt(chart.min,unit)} to {fmt(chart.max,unit)}</small><button disabled={!inRange} onClick={()=>go(row.time)}>Replay here ↗</button></div>
 </article>
}
export function Debrief({record,flight,review={},rules,go}:{record:RecordingCheckpoint|null;flight:ActiveDispatch;review?:Review;rules:RuleEvent[];go:(time:number)=>void}){
 const dep=useMemo(()=>samples(record?.departure),[record]);
 const groups=useMemo(()=>attempts(record),[record]);
 const [index,select]=useState(Math.max(0,groups.length-1));
 const selected=groups[index],app=selected?.rows??[],last=index===groups.length-1;
 const lift=transition(dep,0),touch=transition(app,1);
 const lm=review.landing,dm=review.departure;
 const runway=last&&lm?.runway||flight.simbrief.arrival_rwy;
 const aligned=useMemo(()=>alignment(app,flight.arrival.runways??[],runway),[app,flight,runway]);
 const rollout=touch?aligned.filter(r=>r.time>=touch.time&&r.ground===1):[];
 const td=rollout[0],end=rollout.at(-1);
 const fuel=useMemo(()=>burn(record),[record]),ls=flight.simbrief.loadsheet;
 const trip=ls?.fuel_trip==null?null:ls.fuel_trip*(ls.units==="lbs" ? 0.45359237 : 1);
 const [previous,setPrevious]=useState<{rate:number|null;fuel:number|null}|null>(null);
 useEffect(()=>{
   let live=true;const account=review.account;if(!account)return;
   setPrevious(null);
   void (async()=>{
    const ids=await archiveIndex(account);
    const start=review.id?ids.indexOf(review.id)+1:0;
    for(const id of ids.slice(start)){
      if(!live)return;
      const prev=await localReplay(account,id);
      if(!prev?.recording||prev.dispatch.departure.icao!==flight.departure.icao||prev.dispatch.arrival.icao!==flight.arrival.icao||!flight.aircraft?.icao||prev.dispatch.aircraft?.icao!==flight.aircraft.icao)continue;
      if(live)setPrevious({rate:prev.landing_metrics?.touchdown_vs_fpm??null,fuel:burn(prev.recording)});break;
    }
   })().catch(()=>{});
   return ()=>{live=false};
 },[review.account,review.id,flight]);
 const c=record?.cabin;
 return <div className="db8">
  <div className="db8-stats">
   <div>Touchdown<strong>{fmt(lm?.touchdown_vs_fpm,"fpm")}</strong>{fmt(lm?.touchdown_g_force,"G",2)}</div>
   <div>Airborne fuel used<strong>{fmt(fuel,"kg")}</strong>{trip!=null&&fuel!=null?fmt(fuel-trip,"kg vs plan"):"Liftoff to touchdown"}</div>
   <div>Go-arounds<strong>{lm?.go_around_count??"—"}</strong>{groups.length} arrival segments</div>
   <div>Rule events<strong>{rules.length}</strong>{review.website&&<button onClick={review.website}>Full report ↗</button>}</div>
  </div>
  {previous&&<p>Previous flight on this route and aircraft type · {fmt(previous.rate,"fpm")} · {fmt(previous.fuel,"kg airborne fuel")}</p>}
  <h2>Departure</h2>
  <p>{lift?"Liftoff · "+utc(lift.time)+" UTC · ":""}{fmt(dm?.liftoff_ias_kt,"kt IAS")} · {fmt(dm?.liftoff_pitch_deg,"° pitch",1)}</p>
  <LinkedPlots><Plot rows={dep} label="Climb · AGL" field="agl" go={go} mark={lift?.time}/><Plot rows={dep} label="Departure · groundspeed" field="speed" go={go} mark={lift?.time}/></LinkedPlots>
  <div className="db8-actions">{configuration(dep).map(e=><button key={e.time} onClick={()=>go(e.time)}>{utc(e.time)} · {e.text}</button>)}</div>
  <h2>Approach & rollout</h2>
  {groups.length>1&&<div className="db8-actions">{groups.map((g,i)=><button key={i} aria-pressed={i===index} onClick={()=>select(i)}>{g.missed?"Go-around":i===groups.length-1&&transition(g.rows,1)?"Landing":"Segment"} · {utc(g.rows[0].time)}</button>)}</div>}
  <p>{runway?(last&&lm?.runway?"Detected ":"Planned reference ")+runway:"Runway unavailable"} · {touch?"Touchdown sample "+utc(touch.time)+" UTC":"No touchdown transition in this segment"}</p>
  <LinkedPlots key={index}>
    <Plot rows={app} label="Approach · AGL" field="agl" go={go} mark={touch?.time} missed={selected?.missed}/>
    <Plot rows={aligned} label="Centreline · left − / right +" field="offset" go={go} mark={touch?.time} missed={selected?.missed}/>
    {touch&&<><Plot rows={app.filter(r=>r.time>=touch.time)} label="Rollout · groundspeed" field="speed" go={go}/><Plot rows={rollout} label="Rollout · lateral offset" field="offset" go={go}/></>}
  </LinkedPlots>
  <div className="db8-actions">{configuration(app).map(e=><button key={e.time} onClick={()=>go(e.time)}>{utc(e.time)} · {e.text}</button>)}</div>
  {td?.length!=null&&td.along!=null&&td.along>=0&&td.along<=td.length&&<article>
    <div><b>Runway {runway} · touchdown position</b><span>{Math.round(100*td.along/td.length)}% along reference · {fmt(td.length,"m")}</span></div>
    <button className="db8-runway" aria-label="Replay touchdown" onClick={()=>go(td.time)}>
      <i style={{left:100*td.along/td.length+"%"}}/>
    </button>
    <div><small>Threshold</small><small>Along-track position only · select to replay</small><small>End</small></div>
  </article>}
  {touch&&<p>Touchdown from threshold · {fmt(td?.along??(last?lm?.distance_from_threshold_m:null),"m")} · Offset {fmt(td?.offset??(last?lm?.centerline_offset_m:null),"m",1)} · Recorded along-runway change {fmt(td?.along!=null&&end?.along!=null&&td!==end?end.along-td.along:null,"m")}</p>}
  <small>Time runs left to right. Red marks the first recorded transition. Offsets use dispatch runway geometry. Gaps over 30 seconds start separate arrival segments.</small>
  <h2>Cabin</h2>
  {ls?.pax_count===0?<p>No passengers planned.</p>:c?<><p>Sign off · {c.signKnown?fmt(c.off/60000,"min",1):"Unknown"} · Estimated turbulence · {c.rideKnown?fmt(c.rough/60000,"min",1):"Unknown"} · Simulated service {Math.floor(c.service/12000)}%</p>
  <p>Simulated feedback · {c.air>=30000&&c.rideKnown>=c.air/2?(c.rough/c.rideKnown>.08?"We felt frequent bumps.":"The ride was mostly smooth."):"Too little ride data."} {lm?.touchdown_vs_fpm!=null&&Math.abs(lm.touchdown_vs_fpm)>400?"We felt a firm touchdown.":""}</p></>:<p>No cabin data recorded.</p>}
  <h2>Rule timeline · {rules.reduce((total,event)=>total-Math.min(0,event.points),0)} pts deducted</h2>
  {rules.length===0&&<p>No rule events recorded.</p>}
  {rules.map((r,i)=>{const t=Date.parse(r.triggered_at);return <button key={i} disabled={!Number.isFinite(t)} onClick={()=>go(t)}>{Number.isFinite(t)?utc(t)+" UTC":"Time unknown"} · {r.rule_name} · {r.points} pts</button>})}
 </div>
}
