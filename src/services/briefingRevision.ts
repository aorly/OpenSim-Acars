import type {ActiveDispatch} from "../types/acars";
export interface BriefingChange {label:string;before:string;after:string}
const airport=(value:string)=>value.trim().toUpperCase();
export function sameDispatch(a:ActiveDispatch,b:ActiveDispatch){return a.flight_id===b.flight_id&&a.bid_id===b.bid_id&&a.aircraft?.id===b.aircraft?.id&&airport(a.departure.icao)===airport(b.departure.icao)&&airport(a.arrival.icao)===airport(b.arrival.icao);}
export function briefingSignature(dispatch:ActiveDispatch){return JSON.stringify([dispatch.simbrief,dispatch.alternate_icao,dispatch.alternate]);}
export function briefingChanges(current:ActiveDispatch,incoming:ActiveDispatch):BriefingChange[]{
 if(!sameDispatch(current,incoming)||!current.simbrief.ofp_id||!incoming.simbrief.ofp_id)return [];
 const changes:BriefingChange[]=[];
 const samePlan=current.simbrief.ofp_id===incoming.simbrief.ofp_id;
 const add=(label:string,before:unknown,after:unknown)=>{if((!samePlan||(before!=null&&before!==""))&&(before??null)!==(after??null))changes.push({label,before:before==null||before===""?"Not supplied":String(before),after:after==null||after===""?"Not supplied":String(after)});};
 const a=current.simbrief,b=incoming.simbrief;
 add("Plan ID",a.ofp_id,b.ofp_id);add("ATC route",a.route,b.route);add("Departure runway",a.departure_rwy,b.departure_rwy);add("Arrival runway",a.arrival_rwy,b.arrival_rwy);add("SID",a.sid,b.sid);add("STAR",a.star,b.star);add("Cruise",a.cruise_fl==null?null:`FL${a.cruise_fl}`,b.cruise_fl==null?null:`FL${b.cruise_fl}`);add("Alternate",current.alternate_icao,incoming.alternate_icao);
 for(const [key,label] of [["fuel_block","Block fuel"],["fuel_trip","Trip fuel"],["fuel_reserve","Reserve fuel"]] as const){const av=a.loadsheet?.[key],bv=b.loadsheet?.[key];add(label,av==null?null:`${av} ${a.loadsheet?.units??"kg"}`,bv==null?null:`${bv} ${b.loadsheet?.units??"kg"}`);}
 add("Planned departure",a.loadsheet?.std_utc,b.loadsheet?.std_utc);
 if((!samePlan||!!a.waypoints?.length)&&JSON.stringify(a.waypoints??[])!==JSON.stringify(b.waypoints??[]))changes.push({label:"Resolved waypoints",before:`${a.waypoints?.length??0} fixes`,after:`${b.waypoints?.length??0} fixes · geometry or planning values changed`});
 if(a.ofp_text&&b.ofp_text&&a.ofp_text!==b.ofp_text)changes.push({label:"OFP document",before:"Selected document",after:"Updated document received"});
 return changes;
}
export function canAcceptRevision(current:ActiveDispatch|null,base:ActiveDispatch,incoming:ActiveDispatch,active:boolean){return !active&&!!current&&sameDispatch(current,incoming)&&sameDispatch(current,base)&&briefingSignature(current)===briefingSignature(base);}
