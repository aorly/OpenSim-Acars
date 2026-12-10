import {useEffect} from "react";
import {Marker} from "maplibre-gl";
import type {GeoJSONSource,Map as FlightMap} from "maplibre-gl";
import type {FeatureCollection,Point,MultiPolygon} from "geojson";
import {invoke} from "@tauri-apps/api/core";
import {loadPreferences} from "../services/preferences";
import type {NavSource} from "../services/localMapGround";

type Facility={ident:string;kind:string;lat:number;lon:number};
type LocalView={points:Facility[];source:string;cycle:string|null};
export function LocalNavigationLayer({map,source,live,icao,status,dark}:{dark:boolean;map:FlightMap|null;source:NavSource;live:boolean;icao?:string;status:(s:string)=>void}){
 useEffect(()=>{
   if(!map)return;
   let closed=false,revision=0,timer:ReturnType<typeof setTimeout>;
   let cache:Promise<Facility[]>|undefined,expires=0;
   const sourceId="local-navigation",layers=["local-navigation-point"];
   let labels:Marker[]=[];
   const clear=()=>{labels.forEach(m=>m.remove());labels=[];for(const id of layers)if(map.getLayer(id))map.removeLayer(id);if(map.getSource(sourceId))map.removeSource(sourceId);};
   async function load(){
     if(!map||closed||!map.getLayer("planned-route-line"))return;
     const rev=++revision,center=map.getCenter(),bounds=map.getBounds();
     const radius=Math.min(160,Math.max(4,(bounds.getNorth()-bounds.getSouth())*45));
     let rows:Facility[]=[],label="";
     if(source==="auto"&&live){
       if(!cache||Date.now()>expires){expires=Date.now()+60000;cache=invoke<Facility[]>("sim_navigation").catch(()=>[]);}
       rows=(await cache).filter(p=>bounds.contains([p.lon,p.lat]));label="MSFS navigation";
     }
     if(source!=="ground"&&!rows.length){
       try{const data=await invoke<LocalView>("local_navigation",{path:localStorage.getItem("lnm-db-path"),choice:source==="scenery"?"scenery":"local",lat:center.lat,lon:center.lng,radius,ident:null});
          rows=data.points;label=[data.source,data.cycle&&"AIRAC "+data.cycle].filter(Boolean).join(" · ");
       }catch{label="Local navigation unavailable";}
     }
     if(closed||rev!==revision||!map.getLayer("planned-route-line"))return;
     status(source==="ground"?"Simulator scenery":label);
     const data:FeatureCollection<Point>={type:"FeatureCollection",features:rows.map(p=>({type:"Feature",properties:{name:p.ident,kind:p.kind},geometry:{type:"Point",coordinates:[p.lon,p.lat]}}))};
     labels.forEach(m=>m.remove());labels=[];
     if(map.getZoom()>=8){
       const occupied=new Set<string>();
       for(const p of rows){
         if(labels.length>=48)break;if(!bounds.contains([p.lon,p.lat]))continue;
         const pixel=map.project([p.lon,p.lat]),cell=Math.floor(pixel.x/60)+","+Math.floor(pixel.y/23);
         if(occupied.has(cell))continue;occupied.add(cell);
         const el=document.createElement("span");el.className="map-wpt-pill";el.textContent=p.ident;el.title=p.kind+" "+p.ident;el.style.pointerEvents="none";
         labels.push(new Marker({element:el,anchor:"bottom",offset:[0,-3]}).setLngLat([p.lon,p.lat]).addTo(map));
       }
     }
     const existing=map.getSource(sourceId) as GeoJSONSource|undefined;
     if(existing){existing.setData(data);return;}
     map.addSource(sourceId,{type:"geojson",data});
     map.addLayer({id:layers[0],type:"circle",source:sourceId,minzoom:6,paint:{"circle-radius":2,"circle-color":["match",["get","kind"],"fix","#aa8ce1","#4aa4ab"]}},"planned-route-casing");
   }
   const schedule=()=>{revision++;clearTimeout(timer);timer=setTimeout(()=>void load(),160);};
   schedule();window.addEventListener("opensim:nav-source",schedule);map.on("moveend",schedule);map.on("style.load",schedule);
   const interval=setInterval(schedule,60000);
   return()=>{closed=true;window.removeEventListener("opensim:nav-source",schedule);clearTimeout(timer);clearInterval(interval);map.off("moveend",schedule);map.off("style.load",schedule);if(map.getStyle())clear();};
 },[map,source,live,status]);

 useEffect(()=>{
   if(!map||!icao)return;
   let active=true;const id="installed-airport-buildings";
   type XY=[number,number];
   const shapes=invoke<{kind:string;polygons:XY[][][]}[]>("sim_scenery_outlines",{ident:icao,community:loadPreferences(localStorage).sceneryFolder||null}).catch(()=>[]);
   const draw=async()=>{
     const result=await shapes;
     if(!active||!map.getLayer("planned-route-casing")||map.getSource(id))return;
     const data:FeatureCollection<MultiPolygon>={type:"FeatureCollection",features:result.map(s=>({type:"Feature",properties:{kind:s.kind},geometry:{type:"MultiPolygon",coordinates:s.polygons}}))};
     map.addSource(id,{type:"geojson",data,maxzoom:20,tolerance:0.25});map.addLayer({id,source:id,type:"fill",minzoom:12,paint:{"fill-color":["match",["get","kind"],"Terminal",dark?"#60798d":"#abbdca",dark?"#545e70":"#bdc1ca"],"fill-opacity":1,"fill-antialias":false}},"planned-route-casing");
     map.addLayer({id:id+"-edge",source:id,type:"line",minzoom:13,layout:{"line-join":"round"},paint:{"line-color":dark?"#a8b7c1":"#596b7b","line-width":["interpolate",["linear"],["zoom"],13,.35,17,.75,20,1.0]}},"planned-route-casing");
   };
   void draw();map.on("style.load",draw);
   return()=>{active=false;map.off("style.load",draw);if(map.getLayer(id+"-edge"))map.removeLayer(id+"-edge");if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);};
 },[map,icao,dark]);
 return null;
}
