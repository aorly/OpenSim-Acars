import type {ActiveDispatch,RouteWaypoint} from "../types/acars";
export interface RoutePoint {lat:number;lon:number;ident:string;altFt:number|null;moraFt:number|null;distNm:number;via:string;procedure:boolean}
const R=3440.065,rad=Math.PI/180;
export function validPosition(lat:unknown,lon:unknown):boolean{return typeof lat==='number'&&Number.isFinite(lat)&&Math.abs(lat)<=90&&typeof lon==='number'&&Number.isFinite(lon)&&Math.abs(lon)<=180;}
export function distanceNm(a:{lat:number;lon:number},b:{lat:number;lon:number}):number{const p=(b.lat-a.lat)*rad,l=(b.lon-a.lon)*rad,q=Math.sin(p/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(l/2)**2;return 2*R*Math.atan2(Math.sqrt(Math.max(0,q)),Math.sqrt(Math.max(0,1-q)));}
function bearing(a:{lat:number;lon:number},b:{lat:number;lon:number}){const l=(b.lon-a.lon)*rad;return Math.atan2(Math.sin(l)*Math.cos(b.lat*rad),Math.cos(a.lat*rad)*Math.sin(b.lat*rad)-Math.sin(a.lat*rad)*Math.cos(b.lat*rad)*Math.cos(l));}
export function interpolate(a:{lat:number;lon:number},b:{lat:number;lon:number},fraction:number){const d=distanceNm(a,b)/R,h=bearing(a,b),s=d*fraction,p=a.lat*rad;const lat=Math.asin(Math.sin(p)*Math.cos(s)+Math.cos(p)*Math.sin(s)*Math.cos(h))/rad;const lon=a.lon+Math.atan2(Math.sin(h)*Math.sin(s)*Math.cos(p),Math.cos(s)-Math.sin(p)*Math.sin(lat*rad))/rad;return {lat,lon:((lon+540)%360)-180};}
const altitude=(value:unknown)=>typeof value==='number'&&Number.isFinite(value)?value:null;
export function routePoints(dispatch:ActiveDispatch):RoutePoint[]{
 const candidates=[{lat:dispatch.departure.lat,lon:dispatch.departure.lon,ident:dispatch.departure.icao,altFt:altitude(dispatch.departure.elevation_ft),moraFt:null,via:'',procedure:false},...(dispatch.simbrief.waypoints??[]).map(w=>({lat:w.lat,lon:w.lon,ident:w.ident,altFt:altitude(w.altitude_ft),moraFt:altitude(w.mora_ft),via:w.via??'',procedure:!!w.is_sid_star})),{lat:dispatch.arrival.lat,lon:dispatch.arrival.lon,ident:dispatch.arrival.icao,altFt:altitude(dispatch.arrival.elevation_ft),moraFt:null,via:'',procedure:false}];
 const points:RoutePoint[]=[];let total=0;
 for(const c of candidates){if(!validPosition(c.lat,c.lon))continue;const p={...c,lat:c.lat!,lon:c.lon!,distNm:total},last=points.at(-1);if(last){const span=distanceNm(last,p);if(span<.001){last.procedure||=p.procedure;if(p.altFt!==null)last.altFt=p.altFt;continue;}total+=span;}p.distNm=total;points.push(p);}
 return points;
}
export function projectRoute(points:RoutePoint[],position:{lat:number;lon:number},previousNm?:number){
 if(points.length<2||!validPosition(position.lat,position.lon))return null;
 const candidates=[];
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],span=b.distNm-a.distNm;if(span<.001)continue;const d=distanceNm(a,position)/R,angle=bearing(a,position)-bearing(a,b);const along=Math.atan2(Math.sin(d)*Math.cos(angle),Math.cos(d))*R;const t=Math.max(0,Math.min(1,along/span)),closest=interpolate(a,b,t);candidates.push({distNm:a.distNm+t*span,crossTrackNm:distanceNm(position,closest),segment:i-1});}
 candidates.sort((a,b)=>a.crossTrackNm-b.crossTrackNm);const nearest=candidates[0];if(!nearest)return null;
 if(previousNm!==undefined&&Number.isFinite(previousNm)){const tied=candidates.filter(c=>c.crossTrackNm<=nearest.crossTrackNm+.1);tied.sort((a,b)=>Math.abs(a.distNm-previousNm)-Math.abs(b.distNm-previousNm));return tied[0];}return nearest;
}
export function procedureSegments(dispatch:ActiveDispatch,points:RoutePoint[]){
 const sid=dispatch.simbrief.sid?.toUpperCase(),star=dispatch.simbrief.star?.toUpperCase();const found:{kind:'SID'|'STAR';name:string;coordinates:[number,number][]}[]=[];
 const prefix=new Set<number>(),suffix=new Set<number>();for(let i=1;i<points.length&&points[i].procedure;i++)prefix.add(i);for(let i=points.length-1;i>=1&&points[i].procedure;i--)suffix.add(i);
 // Via belongs to the inbound leg. Untagged airport connections are not procedure geometry.
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];let kind:'SID'|'STAR'|null=null;
  if(sid&&b.via.toUpperCase()===sid)kind='SID';else if(star&&b.via.toUpperCase()===star)kind='STAR';
  else if(b.procedure){if(sid&&prefix.has(i)&&(!star||!suffix.has(i)))kind='SID';else if(star&&suffix.has(i)&&(!sid||!prefix.has(i)))kind='STAR';}
  if(kind)found.push({kind,name:kind==='SID'?sid!:star!,coordinates:unwrapCoordinates([[a.lon,a.lat],[b.lon,b.lat]])});
 }return found;
}
export function alternateGeometry(dispatch:ActiveDispatch,airports:{icao:string;lat:number;lon:number}[]){
 const icao=dispatch.alternate_icao?.toUpperCase();if(!icao)return null;
 const alternate=(dispatch.alternate?.icao.toUpperCase()===icao?dispatch.alternate:null)??airports.find(a=>a.icao.toUpperCase()===icao);if(!alternate||!validPosition(alternate.lat,alternate.lon)||!validPosition(dispatch.arrival.lat,dispatch.arrival.lon))return null;
 const supplied=dispatch.simbrief.alternate_waypoints??[],waypoints=supplied.filter(w=>validPosition(w.lat,w.lon));
 const start={lat:dispatch.arrival.lat!,lon:dispatch.arrival.lon!},end={lat:alternate.lat,lon:alternate.lon};
 const coords=waypoints.length?[[start.lon,start.lat],...waypoints.map(w=>[w.lon,w.lat]),[end.lon,end.lat]]:Array.from({length:33},(_,i)=>{const p=interpolate(start,end,i/32);return [p.lon,p.lat];});
 return {icao,lat:end.lat,lon:end.lon,coordinates:unwrapCoordinates(coords as [number,number][]),direct:waypoints.length===0};
}

export function unwrapCoordinates(coords:[number,number][]):[number,number][]{let previous=coords[0]?.[0]??0;return coords.map(([x,y])=>{while(x-previous>180)x-=360;while(x-previous< -180)x+=360;previous=x;return [x,y];});}
