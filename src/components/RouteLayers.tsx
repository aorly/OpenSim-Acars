import {clearanceScope,savedClearance,runwayId} from "../services/flightWorkspace";
import type {GeoJSONSource} from "maplibre-gl";
import {useEffect,useMemo,useState} from "react";
import {LocalNavigationLayer} from "./LocalNavigationLayer";
import {invoke} from "@tauri-apps/api/core";
import {navSource,type NavSource} from "../services/localMapGround";
import {Marker,type Map as AviationMap} from "maplibre-gl";
import type {ActiveDispatch} from "../types/acars";
import type {AiracAirport} from "../engine/airacCache";
import {unwrapCoordinates,alternateGeometry,procedureSegments,routePoints} from "../services/routeGeometry";
export function RouteLayers({map,dispatch,airports,dark,desktop=false,live=false,icao,workspaceKey,basemap}:{workspaceKey?:string;basemap?:string;desktop?:boolean;live?:boolean;icao?:string;map:AviationMap|null;dispatch:ActiveDispatch;airports:AiracAirport[];dark:boolean}){
 const [showAlternate,setShowAlternate]=useState(true),[showProcedures,setShowProcedures]=useState(true),[open,setOpen]=useState(false);
 const points=useMemo(()=>routePoints(dispatch),[dispatch]),alternate=useMemo(()=>alternateGeometry(dispatch,airports),[dispatch,airports]),filed=useMemo(()=>procedureSegments(dispatch,points),[dispatch,points]);
 const [source,setSource]=useState<NavSource>(navSource),[enabled,setEnabled]=useState(true),[status,setStatus]=useState("");
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
   const change=()=>setRevision(v=>v+1);
   for(const event of ["opensim:procedure-clearance","clearance-received","opensim:nav-source","storage"])window.addEventListener(event,change);
   return()=>{for(const event of ["opensim:procedure-clearance","clearance-received","opensim:nav-source","storage"])window.removeEventListener(event,change);};
 },[]);
 const selection=useMemo(()=>{
   function read(arrival:boolean){
     const phase=arrival?"arrival":"departure";
     const note=desktop&&workspaceKey?savedClearance(localStorage,clearanceScope(workspaceKey,phase)):undefined;
     const filedName=(arrival?dispatch.simbrief.star:dispatch.simbrief.sid)?.trim().toUpperCase()??"";
     const filedRunway=runwayId(arrival?dispatch.simbrief.arrival_rwy:dispatch.simbrief.departure_rwy);
     const runway=runwayId(note?.runway)||filedRunway;
     const name=note?.instruction.trim().toUpperCase()||(runway===filedRunway?filedName:"");
     return {name,runway,amended:name!==filedName||runway!==filedRunway,chosen:!!note?.instruction};
   }
   return {SID:read(false),STAR:read(true)};
 },[desktop,workspaceKey,dispatch,revision]);
 const [localSegments,setLocalSegments]=useState<typeof filed>([]);
 useEffect(()=>{
   setLocalSegments([]);if(!desktop)return;
   let current=true;
   async function load(kind:"SID"|"STAR"){
     const pick=selection[kind];
     if(!pick.chosen&&!pick.amended&&(!enabled||source==="ground"||filed.some(seg=>seg.kind===kind)))return [];
     const arrival=kind==="STAR",name=pick.name;
     if(!name)return [];
     const runway=pick.runway;
     const coords=await invoke<[number,number][][]>("local_procedure",{path:localStorage.getItem("lnm-db-path"),choice:source==="scenery"?"scenery":"local",icao:dispatch[arrival?"arrival":"departure"].icao,name,runway,arrival}).catch(()=>[]);
     return coords.map(coordinates=>({name,kind,coordinates}));
   }
   void Promise.all([load("SID"),load("STAR")]).then(lists=>{if(current)setLocalSegments(lists.flat())});return()=>{current=false};
 },[desktop,enabled,source,dispatch,filed,selection]);
 const segments=useMemo(()=>[...filed.filter(seg=>!selection[seg.kind].amended&&!localSegments.some(local=>local.kind===seg.kind)),...localSegments],[filed,localSegments,selection]);
 useEffect(()=>{
   if(!desktop||!map)return;
   const amended=selection.SID.amended||selection.STAR.amended;
   const fixes=(dispatch.simbrief.waypoints??[]).filter(w=>Number.isFinite(w.lat)&&Math.abs(w.lat)<=90&&Number.isFinite(w.lon)&&Math.abs(w.lon)<=180);
   const removed=new Set<number>();
   for(const [kind,name] of [["SID",dispatch.simbrief.sid],["STAR",dispatch.simbrief.star]] as const){
     if(!selection[kind].amended)continue;
     const direction=kind==="SID"?1:-1;let tagged=true;
     for(let i=direction===1?0:fixes.length-1;i>=0&&i<fixes.length;i+=direction){
       const w=fixes[i],same=!!name&&w.via?.toUpperCase()===name.toUpperCase();
       if(!same&&!w.is_sid_star)tagged=false;
       if(same||(tagged&&w.is_sid_star))removed.add(i);
     }
   }
   const sync=()=>{
     const src=map.getSource("planned-route") as GeoJSONSource|undefined;if(!src)return;
     // Keep the en-route fixes. A changed procedure connects only where its recorded legs meet them.
     const coords=amended?[...(selection.SID.amended?[]:[[dispatch.departure.lon,dispatch.departure.lat]]),
       ...fixes.filter((_,i)=>!removed.has(i)).map(w=>[w.lon,w.lat]),...(selection.STAR.amended?[]:[[dispatch.arrival.lon,dispatch.arrival.lat]])]
       .filter((p):p is number[]=>p.every(n=>typeof n==="number"&&Number.isFinite(n))):points.map(p=>[p.lon,p.lat]);
     const route=unwrapCoordinates(coords.map(p=>[p[0],p[1]]));
     src.setData({type:"FeatureCollection",features:route.length<2?[]:[{type:"Feature",properties:{},geometry:{type:"LineString",coordinates:route}}]});
     if(map.getLayer("route-waypoints-dots"))map.setFilter("route-waypoints-dots",removed.size?["!",["in",["get","index"],["literal",[...removed]]]]:null);
     map.getContainer().querySelectorAll<HTMLElement>("[data-filed-fix]").forEach(el=>{el.hidden=removed.has(Number(el.dataset.filedFix));el.style.visibility=el.hidden?"hidden":"";});
   };
   sync();map.on("style.load",sync);return()=>{map.off("style.load",sync);};
 },[desktop,map,selection,dispatch,points]);
 useEffect(()=>{if(!map)return;let marker:Marker|undefined;const ids=['route-alternate','route-procedures'];
 const sync=()=>{if(!map.getLayer("planned-route-line"))return;for(const id of ids){if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}
  if(showAlternate&&alternate){map.addSource(ids[0],{type:'geojson',data:{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:alternate.coordinates}}});map.addLayer({id:ids[0],source:ids[0],type:'line',paint:{'line-color':dark?'#e1eaff':'#976000','line-width':3,'line-dasharray':[3,2]}});marker?.remove();const el=document.createElement('span');el.className='map-wpt-pill';el.textContent=alternate.icao+' · ALTN';marker=new Marker({element:el}).setLngLat([alternate.lon,alternate.lat]).addTo(map);}
  if(showProcedures&&segments.length){map.addSource(ids[1],{type:'geojson',data:{type:'FeatureCollection',features:segments.map(s=>({type:'Feature',properties:{kind:s.kind},geometry:{type:'LineString',coordinates:s.coordinates}}))}});map.addLayer({id:ids[1],source:ids[1],type:'line',paint:{'line-color':['match',['get','kind'],'SID',dark?'#77d5e8':'#006c82',dark?'#ff8299':'#b32343'],'line-width':4}});}
 };const schedule=()=>{if(map.getLayer('planned-route-line'))sync();else map.once('style.load',sync);};schedule();map.on('style.load',schedule);return()=>{marker?.remove();map.off('style.load',sync);map.off('style.load',schedule);if(map.getStyle())for(const id of ids){if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}};
 },[map,alternate,segments,dark,showAlternate,showProcedures]);
 return <div className="map-route-options">{desktop&&enabled&&<LocalNavigationLayer dark={dark} map={map} live={live} source={source} icao={icao} status={setStatus}/>}<button type="button" className="map-pill-btn" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>Route layers</button>{open&&<section aria-label="Route layers"><small>Basemap · {basemap??"OpenFreeMap"}</small>{desktop&&<><label><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>Local navigation</label><label>Data source <select value={source} onChange={e=>{const s=e.target.value as NavSource;setSource(s);localStorage.setItem("sim-map-source",s);window.dispatchEvent(new Event("opensim:nav-source"));}}><option value="auto">Automatic · MSFS first</option><option value="local">Little Navmap navigation</option><option value="scenery">Little Navmap simulator database</option><option value="ground">Simulator scenery only</option></select></label>{enabled&&<small>{status}</small>}</>}<label><input type="checkbox" checked={showAlternate} onChange={e=>setShowAlternate(e.target.checked)}/>Alternate · {dispatch.alternate_icao??'not filed'}</label><small>{alternate?(alternate.direct?'Dashed amber · direct reference; alternate route not supplied.':'Dashed amber · filed alternate route.'):'Alternate coordinates not available in dispatch or the local airport pack.'}</small><label><input type="checkbox" checked={showProcedures} onChange={e=>setShowProcedures(e.target.checked)}/>SID / STAR</label><small>SID {selection.SID.name||"—"} · STAR {selection.STAR.name||"—"}</small><small>{(["SID","STAR"] as const).filter(k=>selection[k].amended&&!localSegments.some(s=>s.kind===k)).map(k=>k+" clearance has no matched drawable legs. ").join("")}{localSegments.length?'Cyan SID / rose STAR · includes local database fix legs. Gaps indicate unavailable leg geometry.':filed.length?'Cyan SID / rose STAR · filed SimBrief legs.':'No matched procedure legs available.'}</small></section>}</div>;
}
