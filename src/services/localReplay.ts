import {TRACE_COLUMNS} from "../engine/flightEngine";
import type {AircraftActionEvent,RecordingCheckpoint,RuleEvent,SimSnapshot} from "../types/acars";
export interface ReplayPoint {time:number;lat:number|null;lon:number|null;altitude:number|null;speed:number|null;heading:number|null;gear:number|null;flaps:number|null;fuel:number|null}
export interface ReplayEvent {time:number;label:string;kind:"rule"|"configuration";detail:string}
const columns=Object.fromEntries(TRACE_COLUMNS.map((key,index)=>[key,index]));
const number=(value:unknown):number|null=>typeof value==="number"&&Number.isFinite(value)?value:null;
export function replayPoints(recording:RecordingCheckpoint|null):ReplayPoint[]{
 if(!recording)return [];
 const points=new Map<number,ReplayPoint>();
 // Denser phase samples replace matching whole-flight samples; all use their own UTC origins.
 for(const segment of [recording.whole_flight,recording.departure,recording.approach_landing]){
  const start=Date.parse(segment?.started_at??"");if(!segment||!Number.isFinite(start))continue;
  for(const sample of segment.samples){if(!Array.isArray(sample))continue;const elapsed=number(sample[columns.t_ms]);if(elapsed===null||elapsed<0)continue;const time=start+elapsed;if(!Number.isFinite(time)||Math.abs(time)>8640000000000000)continue;
   const lat=number(sample[columns.lat]),lon=number(sample[columns.lon]);
   points.set(time,{time,lat:lat!==null&&Math.abs(lat)<=90?lat:null,lon:lon!==null&&Math.abs(lon)<=180?lon:null,altitude:number(sample[columns.alt_true_msl_ft]),speed:number(sample[columns.gs_kt]),heading:number(sample[columns.hdg]),gear:number(sample[columns.gear_down]),flaps:number(sample[columns.flaps_pct]),fuel:number(sample[columns.fuel_kg])});
  }
 }
 return [...points.values()].sort((a,b)=>a.time-b.time);
}
export function replayEvents(rules:RuleEvent[],actions:AircraftActionEvent[]):ReplayEvent[]{
 return [...rules.map(e=>({time:Date.parse(e.triggered_at),label:e.rule_name,kind:"rule" as const,detail:`${e.severity} · ${e.points} points · ${e.phase}`})),...actions.map(e=>({time:Date.parse(e.timestamp_utc),label:e.label,kind:"configuration" as const,detail:e.value}))].filter(e=>Number.isFinite(e.time)).sort((a,b)=>a.time-b.time);
}
export function replayIndex(points:ReplayPoint[],time:number){
 if(!points.length)return 0;let lo=0,hi=points.length-1;
 while(lo<hi){const middle=Math.ceil((lo+hi)/2);if(points[middle].time<=time)lo=middle;else hi=middle-1;}return lo;
}
export function replayPath(points:ReplayPoint[],key:"altitude"|"speed",max:number){
 if(points.length<2)return "";const start=points[0].time,span=Math.max(1,points.at(-1)!.time-start);let path="",previous:number|null=null;
 for(const p of points){const value=p[key];if(value===null){previous=null;continue;}const x=40+(p.time-start)/span*920,y=112-Math.max(0,value)/Math.max(1,max)*96;
 path+=`${previous===null||p.time-previous>15000?"M":"L"}${x.toFixed(1)},${y.toFixed(1)} `;previous=p.time;}
 return path;
}
export function replaySnapshot(point:ReplayPoint):SimSnapshot{
 return {metric_availability:{heading_true:point.heading!==null},sim_rate:1,is_paused:false,connected:point.lat!==null&&point.lon!==null,simulator:"Recorded sample",lat:point.lat??0,lon:point.lon??0,altitude_msl_ft:point.altitude??0,altitude_agl_ft:0,ias_kt:0,gs_kt:point.speed??0,vs_fpm:0,heading_true:point.heading??0,pitch_deg:0,bank_deg:0,g_force:1,fuel_kg:point.fuel??0,on_ground:false,parking_brake:false,engines_running:false,landing_lights_on:false};
}

export function ruleReplaySeries(recording:RecordingCheckpoint|null,event:RuleEvent){
 const aliases:Record<string,string>={altitude_agl_ft:"alt_agl_ft",pitch_deg:"pitch",bank_deg:"bank",abs_bank_deg:"bank"};
 const clauses=event.evidence?.condition.all?.length?event.evidence.condition.all:event.evidence?.condition.any??[];
 const clause=clauses.find(c=>columns[aliases[c.metric]??c.metric]!==undefined&&typeof c.value==='number');
 const eventTime=Date.parse(event.triggered_at);if(!recording||!clause||!Number.isFinite(eventTime))return null;
 const column=columns[aliases[clause.metric]??clause.metric],values=new Map<number,number|null>();
 for(const segment of [recording.whole_flight,recording.departure,recording.approach_landing]){
  const start=Date.parse(segment?.started_at??'');if(!segment||!Number.isFinite(start))continue;
  for(const sample of segment.samples){if(!Array.isArray(sample))continue;const elapsed=number(sample[columns.t_ms]);if(elapsed===null||elapsed<0)continue;const time=start+elapsed;if(Math.abs(time-eventTime)>60000)continue;
   const value=number(sample[column]);values.set(time,value!==null&&clause.metric==='abs_bank_deg'?Math.abs(value):value);
  }
 }
 const points=[...values].sort((a,b)=>a[0]-b[0]).map(([time,value])=>({time,value}));
 return {metric:clause.metric,threshold:Number(clause.value),points,eventTime};
}
