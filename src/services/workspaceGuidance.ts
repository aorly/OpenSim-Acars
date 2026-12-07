import type {FlightPhase} from "../types/acars";
export function phaseWorkspace(phase:FlightPhase, active:boolean){
  if(!active)return {label:"Departure ground",target:"ground-departure" as const};
  if(["boarding","pushback","taxi_out"].includes(phase))return {label:"Departure ground",target:"ground-departure" as const};
  if(["descent","approach","go_around","landing"].includes(phase))return {label:"Arrival setup",target:"approach" as const};
  if(["taxi_in","shutdown"].includes(phase))return {label:"Arrival ground",target:"ground-arrival" as const};
  return {label:"Arrival briefing",target:"briefing" as const};
}
export function contactAge(timestamp:number|null,now=Date.now()){
  if(timestamp===null||!Number.isFinite(timestamp)||timestamp>now+5000)return "Not received";
  const seconds=Math.max(0,Math.floor((now-timestamp)/1000));
  if(seconds<5)return "Just now";
  return seconds<60?`${seconds}s ago`:`${Math.floor(seconds/60)}m ago`;
}
export function validPosition(lat:unknown,lon:unknown):lat is number{
  return typeof lat==="number"&&typeof lon==="number"&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180;
}
export function nearAirport(lat:number,lon:number,airport:{lat:number|null;lon:number|null}){
  if(!validPosition(lat,lon)||!validPosition(airport.lat,airport.lon))return false;
  const rad=Math.PI/180,delta=((lon-airport.lon!+540)%360-180)*rad;
  const a=Math.sin((lat-airport.lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(airport.lat*rad)*Math.sin(delta/2)**2;
  return 3440.065*2*Math.atan2(Math.sqrt(a),Math.sqrt(Math.max(0,1-a)))<8;
}
