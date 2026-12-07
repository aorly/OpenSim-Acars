import type {Feature,Geometry} from "geojson";
export const groundLayers=["runways","taxiways","stands","helipads","aprons"] as const;
export type GroundLayer=typeof groundLayers[number];
export interface GroundLayout {icao:string;source:{provider:string;cycle:string|null;loadedAt:string|null}|null;layers:Record<GroundLayer,Feature<Geometry>[]>;truncated:string[];excluded:number}
const text=(value:unknown,max=120)=>typeof value==="string"?value.slice(0,max):"";
function position(value:unknown):value is [number,number]{return Array.isArray(value)&&value.length>=2&&typeof value[0]==="number"&&typeof value[1]==="number"&&Number.isFinite(value[0])&&Number.isFinite(value[1])&&Math.abs(value[0])<=180&&Math.abs(value[1])<=90;}
export function parseGroundLayout(value:unknown,icao:string):GroundLayout{
 if(!value||typeof value!=="object")throw new Error("Invalid ground layout response.");
 const data=value as Record<string,any>;if(data.icao!==icao)throw new Error("Ground layout airport does not match.");
 const layers={runways:[],taxiways:[],stands:[],helipads:[],aprons:[]} as GroundLayout["layers"];
 const limits={runways:40,taxiways:3000,stands:800,helipads:100,aprons:100};
 let excluded=Number.isFinite(data.excluded)?Math.max(0,Number(data.excluded)):0;
 for(const layer of groundLayers)for(const feature of (Array.isArray(data.layers?.[layer])?data.layers[layer]:[]).slice(0,limits[layer])){
  const geometry=feature?.geometry;let coordinates:any;
  if((layer==="stands"||layer==="helipads")&&geometry?.type==="Point"&&position(geometry.coordinates))coordinates=geometry.coordinates.slice(0,2);
  if((layer==="runways"||layer==="taxiways")&&geometry?.type==="LineString"&&Array.isArray(geometry.coordinates)&&geometry.coordinates.length>=2&&geometry.coordinates.length<=2001&&geometry.coordinates.every(position))coordinates=geometry.coordinates.map((p:number[])=>p.slice(0,2));
  if(layer==="aprons"&&geometry?.type==="Polygon"&&Array.isArray(geometry.coordinates)&&geometry.coordinates.length===1){const ring=geometry.coordinates[0];if(Array.isArray(ring)&&ring.length>=4&&ring.length<=2001&&ring.every(position)&&ring[0][0]===ring.at(-1)![0]&&ring[0][1]===ring.at(-1)![1])coordinates=[ring.map((p:number[])=>p.slice(0,2))];}
  if(!coordinates){excluded++;continue;}
  layers[layer].push({type:"Feature",properties:{name:text(feature.properties?.name,100)},geometry:{type:geometry.type,coordinates} as Geometry});
 }
 return {icao,source:data.source&&typeof data.source==="object"?{provider:text(data.source.provider)||"Unknown",cycle:text(data.source.cycle)||null,loadedAt:text(data.source.loadedAt)||null}:null,layers,truncated:Array.isArray(data.truncated)?data.truncated.filter((v:unknown)=>typeof v==="string"&&groundLayers.includes(v as GroundLayer)):[],excluded};
}
export async function fetchGroundLayout(base:string,key:string,icao:string,signal:AbortSignal):Promise<GroundLayout>{
 if(!/^[A-Z0-9]{3,4}$/.test(icao))throw new Error("Airport code is invalid.");
 const url=`${base.replace(/\/+$/,"")}/stand?icao=${encodeURIComponent(icao)}&layout=1`;
 const headers={Accept:"application/json","X-API-Key":key};let body:string,status:number;
 if(typeof window!=="undefined"&&"__TAURI_INTERNALS__" in window){const {invoke}=await import("@tauri-apps/api/core");const response=await invoke<{status:number;body:string}>("native_http_request",{req:{url,method:"GET",headers,body:null}});body=response.body;status=response.status;}
 else {const response=await fetch(url,{headers,signal,credentials:"omit"});status=response.status;body=await response.text();}
 if(status<200||status>=300)throw new Error(status===404?"This airline server does not yet supply ground layouts.":`Ground layout request failed (HTTP ${status}).`);
 if(body.length>2000000)throw new Error("Ground layout is larger than the supported limit.");
 if(signal.aborted)throw new Error("Ground layout request cancelled.");
 let parsed:unknown;try{parsed=JSON.parse(body);}catch{throw new Error("Ground layout response was not valid JSON.");}
 return parseGroundLayout(parsed,icao);
}

export function groundExtent(layout:GroundLayout):[[number,number],[number,number]]|null{
 const points:number[][]=[];
 const visit=(coordinates:unknown)=>{if(position(coordinates))points.push(coordinates);else if(Array.isArray(coordinates))coordinates.forEach(visit);};
 for(const layer of groundLayers)for(const feature of layout.layers[layer])visit(feature.geometry.type==="GeometryCollection"?[]:feature.geometry.coordinates);
 if(!points.length)return null;const reference=points[0][0];let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
 for(const [lon,lat] of points){const wrapped=reference+((lon-reference+540)%360-180);west=Math.min(west,wrapped);east=Math.max(east,wrapped);south=Math.min(south,lat);north=Math.max(north,lat);}
 return [[west,south],[east,north]];
}
