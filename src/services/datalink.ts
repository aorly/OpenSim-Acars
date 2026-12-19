import type {ActiveDispatch} from "../types/acars";
import type {HoppieMessage} from "./hoppieService";

export type Entry=HoppieMessage & {id:string;status:"received"|"sending"|"accepted"|"unknown";read:boolean;replyTo?:string};
export type Draft={station:string;type:"telex"|"cpdlc";body:string;replyTo?:string};
export const stationOk=(s:string)=>/^[A-Z0-9]{2,8}$/.test(s);
export function parseInbox(raw:string):HoppieMessage[]{
  if(!/^ok(?:\s|$)/i.test(raw))throw Error("Poll rejected by Hoppie. Check logon and callsign.");
  const entries:HoppieMessage[]=[];
  let rest=raw.slice(2).trim();
  while(rest){
    const match=/^\{(?:\d+\s+)?([A-Za-z0-9_-]+)\s+([A-Za-z0-9_-]+)\s+\{([^{}]*)\}\s*\}/.exec(rest);
    if(!match)throw Error("Unexpected Hoppie inbox format. Check the station log.");
    entries.push({from:match[1].toUpperCase(),type:match[2].toLowerCase(),packet:match[3].trim(),receivedAt:new Date().toISOString()});
    rest=rest.slice(match[0].length).trim();
  }
  return entries;
}
export function decode(packet:string){
 const m=/^\/data2\/(\d{1,6})\/(\d{0,6})\/([A-Z]+)\/([\s\S]+)$/i.exec(packet);
 if(!m)return null;
 const choices:Record<string,string[]>={WU:["WILCO","UNABLE","STANDBY"],AN:["AFFIRM","NEGATIVE","STANDBY"],R:["ROGER","STANDBY"]};
 return {id:m[1],reference:m[2],body:m[4].replace(/@/g," ").trim(),choices:choices[m[3].toUpperCase()]??[]};
}
export function received(old:Entry[],messages:HoppieMessage[]){
 const result=old.slice();
 for(const message of messages){
  if(message.type==="cpdlc"&&decode(message.packet)&&result.some(m=>m.status==="received"&&m.from===message.from&&m.packet===message.packet))continue;
  result.push({...message,status:"received",read:false,id:crypto.randomUUID()});
 }
 return result.slice(-150);
}
export function restore(raw:string|null):Entry[]{
 const entries=JSON.parse(raw??"[]");
 if(!Array.isArray(entries)||!entries.every(m=>m&&["received","accepted","unknown","sending"].includes(m.status)&&["packet","type","from","id","receivedAt"].every(k=>typeof m[k]==="string")))throw Error("Invalid inbox");
 return entries.slice(-150).map(m=>m.status==="sending"?{...m,status:"unknown"}:m);
}
export function reply(incoming:Entry,value:string,seq:number):Draft{
 const original=decode(incoming.packet);
 if(incoming.status!=="received"||incoming.type!=="cpdlc"||!original?.choices.includes(value)||!Number.isInteger(seq)||seq<1)throw Error("Invalid CPDLC reply");
 return {station:incoming.from,type:"cpdlc",body:"/data2/"+seq+"/"+original.id+"/N/"+value,replyTo:incoming.id};
}
export function validate(d:Draft,caller:string){
 if(!stationOk(caller)||!stationOk(d.station)||d.station===caller||d.station==="SERVER")return "Check the flight callsign and destination station.";
 if(!d.body.trim()||d.body.length>500||/[^\x20-\x7E\n]|[{}]/.test(d.body))return "Enter 1–500 plain English characters without braces.";
 return "";
}
export function pdc(d:ActiveDispatch,stand:string,atis:string){
 if(!d.aircraft?.icao||!stand.trim()||!/^[A-Z]$/.test(atis))return "";
 return ["REQUEST PREDEP CLEARANCE",d.callsign+" "+d.aircraft.icao+" TO "+d.arrival.icao,"AT "+d.departure.icao+" STAND "+stand.trim(),"ATIS "+atis].join("\n");
}
export function oceanic(callsign:string,fix:string,utc:string,mach:string,level:string){
 if(!/^[A-Z0-9]{2,7}$/.test(fix)||!/^([01]\d|2[0-3])[0-5]\d$/.test(utc)||!/^\d{2}$/.test(mach)||!(/^\d{3}$/.test(level)))return "";
 return "REQUEST OCEANIC CLEARANCE\n"+callsign+" ENTRY "+fix+" "+utc+"Z\nMACH 0."+mach+" FL"+level;
}
