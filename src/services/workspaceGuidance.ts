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
function airportDistanceNm(lat:number,lon:number,airport:{lat:number|null;lon:number|null}){
  if(!validPosition(lat,lon)||!validPosition(airport.lat,airport.lon))return Infinity;
  const rad=Math.PI/180,delta=((lon-airport.lon!+540)%360-180)*rad;
  const a=Math.sin((lat-airport.lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(airport.lat*rad)*Math.sin(delta/2)**2;
  return 3440.065*2*Math.atan2(Math.sqrt(a),Math.sqrt(Math.max(0,1-a)));
}

export function nearAirport(lat:number,lon:number,airport:{lat:number|null;lon:number|null}){
  return airportDistanceNm(lat,lon,airport)<8;
}

type SurfaceFacility={lat:number|null;lon:number|null;icao?:string;ident?:string};
export function nearestSurfaceAirport(lat:number,lon:number,...groups:ReadonlyArray<SurfaceFacility>[]){
  let nearest:string|null=null, limit=9000/1852;
  for(const rows of groups)for(const airport of rows){
    const ident=airport.ident??airport.icao;
    if(!ident||airport.lat===null||Math.abs(lat-airport.lat)>.1)continue;
    const distance=airportDistanceNm(lat,lon,airport);
    if(distance<limit){nearest=ident;limit=distance;}
  }
  return nearest;
}
