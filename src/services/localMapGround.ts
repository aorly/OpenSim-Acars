import type {GroundLayout} from "./groundLayout";
import type {Feature,LineString,Point} from "geojson";
type XY=[number,number];
export type NavSource="auto"|"local"|"scenery"|"ground";
export function navSource():NavSource{
 const value=localStorage.getItem("sim-map-source");
 return value==="local"||value==="scenery"||value==="ground"?value:"auto";
}
type Ground={
 origin:XY; points:Record<number,XY>;names:Record<number,string>;
 stands:Record<number,{pos:XY;kind:number;name:number;number:number;radius?:number}>;
 paths:{kind:number;start:number;end:number;name_index:number}[];
 runways:{lat:number;lon:number;heading:number;length:number;ends:string}[];
};
export function toTaxiLayout(data:Ground,icao:string,provider:string):GroundLayout{
 const [lat,lon]=data.origin;
 const offset=(x:number,y:number,lat0=lat,lon0=lon):XY=>[((lon0+x/(111120*Math.cos(lat0*Math.PI/180))+540)%360)-180,lat0+y/111120];
 const line=(name:string,a:XY,b:XY):Feature<LineString>=>({type:"Feature",properties:{name},geometry:{type:"LineString",coordinates:[a,b]}});
 const taxiways=data.paths.flatMap(p=>{
   if(![1,3,4].includes(p.kind))return [];
   const a=data.points[p.start],b=p.kind===3?data.stands[p.end]?.pos:data.points[p.end];
   return a&&b?[line(p.kind===3?"":data.names[p.name_index]??"",offset(...a),offset(...b))]:[];
 });
 const stands=Object.values(data.stands).filter(s=>s.kind!==13).map((s):Feature<Point>=>({type:"Feature",properties:{radius:s.radius,name:(s.name>=12&&s.name<=37?String.fromCharCode(65+s.name-12):"")+s.number},geometry:{type:"Point",coordinates:offset(...s.pos)}}));
 const runways=data.runways.map(r=>{
   const theta=r.heading*Math.PI/180,x=r.length/2*Math.sin(theta),y=r.length/2*Math.cos(theta);
   return line(r.ends,offset(-x,-y,r.lat,r.lon),offset(x,y,r.lat,r.lon));
 });
 return {icao,source:{provider,cycle:null,loadedAt:null},excluded:0,truncated:[],layers:{taxiways,stands,runways,aprons:[],helipads:[]}};
}
export async function desktopGround(icao:string,source:NavSource,connected:boolean):Promise<GroundLayout>{
 const {invoke}=await import("@tauri-apps/api/core");
 const order=source==="ground"?["sim"]:source==="auto"?[...(connected?["sim"]:[]),"scenery","local"]:[source,...(source==="local"?["scenery"]:[]),...(connected?["sim"]:[])];
 let partial:GroundLayout|undefined;
 for(const id of order){
   try{
     const raw=await invoke<Ground>(id==="sim"?"sim_airport_ground":"local_ground",{path:localStorage.getItem("lnm-db-path"),ident:icao,choice:id});
     const layout=toTaxiLayout(raw,icao,id==="sim"?"MSFS scenery":"Little Navmap · "+(id==="scenery"?"simulator database":"navigation database"));
     if(layout.layers.taxiways.length&&layout.layers.runways.length)return layout;
     partial??=layout;
   }catch{/* Try the next installed source. */}
 }
 if(partial)return partial;
 throw new Error("No local airport layout available.");
}
