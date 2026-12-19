import {useEffect,useMemo,useRef,useState} from "react";
import * as maplibregl from "maplibre-gl";
import {buildAviationStyle} from "./mapStyle";
import type {BookingApi,BookingOptions} from "../services/acarsApi";
import {mapLegs,tripStats,validPhoto,type Leg,type Location,type Preview} from "../services/trip6";
import {invoke} from "@tauri-apps/api/core";
import "../styles/trip6.css";

const duration=(m?:number|null)=>m?Math.floor(m/60)+"h "+(m%60).toString().padStart(2,"0")+"m":"Time unknown";
export function PlanningButton({flight,tail,disabled}:{flight:string;tail:number;disabled:boolean}){
 const [status,setStatus]=useState("");
 const [busy,setBusy]=useState(false);
 return <div className="trip-plan"><button type="button" className="efb-pill-btn" disabled={!flight||!tail||disabled||busy} onClick={async()=>{
 setBusy(true);
 try{await invoke("open_planning",{flight,tail});setStatus("Finish in the airline window. Refresh dispatch to load the saved plan.");}
 catch{setStatus("Could not open planning. Close any existing planning window or use airline dispatch.");}
 finally{setBusy(false);}
 }}>Plan with SimBrief ↗</button>{status&&<small role="status">{status}</small>}</div>
}
function LegMap({legs,airports,dark}:{legs:Leg[];airports:Location[];dark:boolean}){
 const holder=useRef<HTMLDivElement>(null),[failed,fail]=useState(false);
 const paths=mapLegs(legs,airports);
 const key=JSON.stringify(paths);
 useEffect(()=>{
   if(!holder.current||!paths.length)return;
   let map:maplibregl.Map;
   try{map=new maplibregl.Map({container:holder.current,style:buildAviationStyle(dark,null),attributionControl:{compact:true},dragRotate:false,scrollZoom:false});}
   catch{fail(true);return;}
   const bounds=new maplibregl.LngLatBounds();
   const seen=new Set<string>();
   for(const {coords,leg} of paths)coords.forEach((p,i)=>{
     bounds.extend(p);
     const code=i?leg.arrival:leg.departure;
     if(seen.has(code))return;
     seen.add(code);
     const el=document.createElement("b");el.textContent=code;el.className="trip-pin";
     new maplibregl.Marker({element:el}).setLngLat(p).addTo(map);
   });
   const fit=()=>map.fitBounds(bounds,{padding:48,maxZoom:9,duration:0});
   map.addControl(new maplibregl.NavigationControl({showCompass:false}),"top-right");
   map.once("style.load",()=>{
    map.addSource("trip",{type:"geojson",data:{type:"FeatureCollection",features:paths.map(({coords,leg})=>({type:"Feature",properties:{done:!!leg.completed},geometry:{type:"LineString",coordinates:coords}}))}});
    map.addLayer({id:"trip",type:"line",source:"trip",paint:{"line-width":3,"line-color":["case",["get","done"],"#8793a7",dark?"#ffbf46":"#230c93"]}});
   });
   fit();const observer=new ResizeObserver(()=>{map.resize();fit()});observer.observe(holder.current);
   return ()=>{observer.disconnect();map.remove()};
 },[key,dark]);
 if(!paths.length||failed)return <small>Map unavailable for these airports.</small>;
 return <><div ref={holder} className="trip-map" aria-label="Interactive route overview"/><small>Direct connections · {paths.length} of {legs.length} legs mapped</small></>;
}
type Props={api:BookingApi;origin:string;target:string;airports:Location[];item?:BookingOptions["items"][number];allowance:number;dark:boolean;plan:Leg[];setPlan:(legs:Leg[])=>void;next:(from:string)=>void};
export function TripPreview({api,origin,target,airports,item,allowance,dark,plan,setPlan,next}:Props){
 const current:Leg={departure:origin,arrival:target,minutes:item?.minutes};
 const [itinerary,setItinerary]=useState(false),[map,setMap]=useState(false);
 const [broken,setBroken]=useState("");
 const legs=itinerary&&plan.length?plan:item?.legs?.length?item.legs:[current];
 const codes=[...new Set(legs.flatMap(l=>[l.departure,l.arrival]))].slice(0,60).join(",");
 const [preview,set]=useState<Preview|null>(null);
 useEffect(()=>{
   set(null);let live=true;
   const t=setTimeout(()=>{if(api.bookingPreview)api.bookingPreview(codes,target).then(x=>{if(live)set(x)}).catch(()=>{})},350);
   return ()=>{live=false;clearTimeout(t)};
 },[codes,target,api]);
 const photo=preview?.photos?.[0];
 const locations=useMemo(()=>[...airports,...(preview?.airports??[])],[airports,preview]);
 const stats=tripStats(legs,allowance);
 const same=plan.at(-1)?.departure===origin&&plan.at(-1)?.arrival===target;
 const credit=(name:string)=>void invoke("open_external_url",{url:"https://unsplash.com/"+name+"?utm_source=opensim_acars&utm_medium=referral"}).catch(()=>{});
 return <section className="trip-preview">
  {!itinerary&&photo&&photo.src!==broken&&validPhoto(photo)&&<div className="trip-photo"><img alt="" src={photo.src} referrerPolicy="no-referrer" onError={()=>setBroken(photo.src)}/><div><button onClick={()=>credit("@"+photo.user)}>{photo.author}</button> / <button onClick={()=>credit("")}>Unsplash ↗</button></div></div>}
  <div className="trip-tools">
   <button type="button" aria-expanded={map} onClick={()=>setMap(!map)}>{map?"Close map":"Route map"}</button>
   <button type="button" disabled={same||plan.length>=12} onClick={()=>{setPlan([...plan,current]);setItinerary(true)}}>+ Add leg</button>
   {!!plan.length&&<button type="button" aria-pressed={itinerary} onClick={()=>setItinerary(!itinerary)}>{itinerary?"Selection":"Trip · "+plan.length}</button>}
  </div>
  {map&&<LegMap legs={legs} airports={locations} dark={dark}/>}
  {itinerary&&!!plan.length&&<><ol>{plan.map((l,i)=><li key={i}>{l.departure} → {l.arrival} · {duration(l.minutes)} <button aria-label={"Remove leg "+(i+1)} onClick={()=>{setPlan(plan.filter((_,k)=>k!==i));if(plan.length===1)setItinerary(false)}}>×</button></li>)}</ol>
    <button onClick={()=>{next(plan.at(-1)!.arrival);setItinerary(false)}}>Find onward flights from {plan.at(-1)!.arrival} →</button><small>Planning only. Reserve the selected flight separately.</small></>}
  {legs.length>1&&<small>{stats.remaining.length} remaining · {duration(stats.minutes)} including {allowance} min per leg{stats.gaps.length?" · Positioning needed at "+stats.gaps.map(l=>l.departure).join(", "):""}</small>}
  {!itinerary&&item&&(item.time_points!=null||item.bonus_points!=null)&&<small>Estimated · {item.time_points!=null?item.time_points+" time pts":""}{item.bonus_points!=null?" + "+item.bonus_points+" conditional bonus pts":""}</small>}
 </section>
}
