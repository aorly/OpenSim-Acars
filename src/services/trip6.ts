export type Leg={departure:string;arrival:string;minutes?:number|null;completed?:boolean};
export type Location={icao:string;lat:number;lon:number;name:string};
export type Preview={airports:Location[];photos:{src:string;author:string;user:string}[]};
export function tripStats(legs:Leg[],allowance:number){
 const remaining=legs.filter(l=>!l.completed);
 const gaps=remaining.filter((leg,i)=>i>0&&remaining[i-1].arrival!==leg.departure);
 const minutes=remaining.every(l=>l.minutes!=null&&l.minutes>0)?remaining.reduce((total,l)=>total+l.minutes!+allowance,0):null;
 return {minutes,gaps,remaining};
}
export function mapLegs(legs:Leg[],places:Location[]){
 const points=new Map(places.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=85&&Math.abs(p.lon)<=180).map(p=>[p.icao,p]));
 const paths:{leg:Leg;coords:[number,number][]}[]=[];
 let last:number|undefined;
 for(const leg of legs){
   const a=points.get(leg.departure),b=points.get(leg.arrival);
   if(!a||!b||a.icao===b.icao)continue;
   const near=(lon:number,origin:number)=>lon+360*Math.round((origin-lon)/360);
   const from=near(a.lon,last??a.lon),to=near(b.lon,from);
   paths.push({leg,coords:[[from,a.lat],[to,b.lat]]});last=to;
 }
 return paths;
}
export function suggested<T extends {reason:string|null;minutes:number|null;aircraft_ids:number[];departure:string}>(items:T[],station:string,minutes:number,buffer:number){
 return items.filter(t=>!t.reason&&t.departure===station&&t.aircraft_ids.length&&t.minutes!=null&&t.minutes>0&&(!minutes||t.minutes+buffer<=minutes))
 .sort((a,b)=>minutes?b.minutes!-a.minutes!:a.minutes!-b.minutes!)[0];
}
export function validPhoto(p:Preview["photos"][number]|undefined){
 return !!p&&typeof p.user==="string"&&typeof p.author==="string"&&/^https:\/\/images\.unsplash\.com\//.test(p.src)&&/^[A-Za-z0-9_-]+$/.test(p.user);
}
