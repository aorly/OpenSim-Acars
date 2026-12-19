import type {PhaseTraceSegment,RunwayEnd,RecordingCheckpoint} from "../types/acars";
import {runwayGeometry,runwayId} from "./approach";

export type Datum={time:number;lat:number|null;lon:number|null;agl:number|null;speed:number|null;ground:number|null;gear:number|null;flaps:number|null;fuel:number|null};
export function samples(segment?:PhaseTraceSegment):Datum[]{
 const start=Date.parse(segment?.started_at??"");
 if(!segment||!Number.isFinite(start))return [];
 const rows:Datum[]=[];
 for(const a of segment.samples){
   if(!Array.isArray(a))continue;
   const val=(i:number)=>Number.isFinite(a[i])?a[i]:null;
   const ms=val(0);
   if(ms===null||ms<0||Math.abs(start+ms)>8640000000000000||ms>604800000||start+ms<=(rows.at(-1)?.time??-Infinity))continue;
   rows.push({time:start+ms,lat:val(1),lon:val(2),agl:val(3),speed:val(5),ground:val(11),fuel:val(14),flaps:val(19),gear:val(20)});
 }
 return rows;
}
export function attempts(record:RecordingCheckpoint|null){
 const rows=samples(record?.approach_landing);
 const missed=(record?.missedAt??[]).filter(Number.isFinite);
 const starts=record?.approachStarts??[];
 const groups:{rows:Datum[];missed:boolean}[]=[];
 for(const row of rows){
   const last=groups.at(-1),prev=last?.rows.at(-1);
   const split=prev&&starts.some(t=>t>prev.time&&t<=row.time);
   if(!last||!prev||split||row.time-prev.time>30000)groups.push({rows:[row],missed:false});
   else last.rows.push(row);

 }
 for(const t of missed){
   const g=groups.filter(g=>g.rows[0].time<=t).at(-1);
   if(g)g.missed=true;
 }
 return groups;
}
export function configuration(rows:Datum[]){
 return rows.flatMap((p,i)=>{
   const prev=rows[i-1];
   if(!prev||p.time-prev.time>3000)return [];
   const changes:string[]=[];
   if(prev.gear!=null&&p.gear!=null&&prev.gear!==p.gear)changes.push(p.gear?"Gear down":"Gear up");
   if(prev.flaps!=null&&p.flaps!=null&&Math.abs(prev.flaps-p.flaps)>=1)changes.push("Flaps "+Math.round(p.flaps)+"%");
   return changes.length?[{time:p.time,text:changes.join(" · ")}]:[];
 }).filter((p,i,all)=>p.text.startsWith("Gear")||!all[i+1]||all[i+1].time-p.time>2000).slice(0,20);
}
export function transition(rows:Datum[],ground:number){
 return rows.find((p,i)=>i>0&&p.ground===ground&&rows[i-1].ground===1-ground&&p.time-rows[i-1].time<=3000);
}
export function alignment(rows:Datum[],runways:RunwayEnd[],ident:string|undefined|null){
 const r=ident&&runways.find(item=>runwayId(item.ident)===runwayId(ident));
 if(!r)return [];
 return rows.map(p=>{
   const geo=p.lat==null||p.lon==null?null:runwayGeometry(r,{lat:p.lat,lon:p.lon});
   return {...p,length:geo?.lengthM??null,offset:geo?.rightM??null,along:geo?.alongM??null};
 });
}
export function burn(record:RecordingCheckpoint|null){
 const from=transition(samples(record?.departure),0);
 const to=transition(attempts(record).at(-1)?.rows??[],1);
 return from?.fuel!=null&&to?.fuel!=null&&to.time>from.time&&from.fuel>=to.fuel&&to.fuel>=0&&!record?.unexpected_fuel_added_kg?from.fuel-to.fuel:null;
}
