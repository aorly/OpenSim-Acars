import {useEffect,useMemo,useState} from "react";
import {LocalNavigationLayer} from "./LocalNavigationLayer";
import {invoke} from "@tauri-apps/api/core";
import {navSource,type NavSource} from "../services/localMapGround";
import {Marker,type Map as AviationMap} from "maplibre-gl";
import type {ActiveDispatch} from "../types/acars";
import type {AiracAirport} from "../engine/airacCache";
import {alternateGeometry,procedureSegments,routePoints} from "../services/routeGeometry";
export function RouteLayers({map,dispatch,airports,dark,desktop=false,live=false,icao}:{desktop?:boolean;live?:boolean;icao?:string;map:AviationMap|null;dispatch:ActiveDispatch;airports:AiracAirport[];dark:boolean}){
 const [showAlternate,setShowAlternate]=useState(true),[showProcedures,setShowProcedures]=useState(true),[open,setOpen]=useState(false);
 const points=useMemo(()=>routePoints(dispatch),[dispatch]),alternate=useMemo(()=>alternateGeometry(dispatch,airports),[dispatch,airports]),filed=useMemo(()=>procedureSegments(dispatch,points),[dispatch,points]);
 const [source,setSource]=useState<NavSource>(navSource),[enabled,setEnabled]=useState(true),[status,setStatus]=useState("");
 const [localSegments,setLocalSegments]=useState<typeof filed>([]);
 useEffect(()=>{
   setLocalSegments([]);if(!desktop||!enabled||source==="ground")return;
   let current=true;
   async function load(kind:"SID"|"STAR"){
     if(filed.some(seg=>seg.kind===kind))return [];
     const arrival=kind==="STAR",name=(arrival?dispatch.simbrief.star:dispatch.simbrief.sid)?.trim().toUpperCase();
     if(!name)return [];
     const runway=(arrival?dispatch.simbrief.arrival_rwy:dispatch.simbrief.departure_rwy)?.replace(/^RW(Y)?/i,"").trim()??"";
     const coords=await invoke<[number,number][][]>("local_procedure",{choice:source==="scenery"?"scenery":"local",icao:dispatch[arrival?"arrival":"departure"].icao,name,runway,arrival}).catch(()=>[]);
     return coords.map(coordinates=>({name,kind,coordinates}));
   }
   void Promise.all([load("SID"),load("STAR")]).then(lists=>{if(current)setLocalSegments(lists.flat())});return()=>{current=false};
 },[desktop,enabled,source,dispatch,filed]);
 const segments=useMemo(()=>[...filed,...localSegments],[filed,localSegments]);
 useEffect(()=>{if(!map)return;let marker:Marker|undefined;const ids=['route-alternate','route-procedures'];
 const sync=()=>{if(!map.getLayer("planned-route-line"))return;for(const id of ids){if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}
  if(showAlternate&&alternate){map.addSource(ids[0],{type:'geojson',data:{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:alternate.coordinates}}});map.addLayer({id:ids[0],source:ids[0],type:'line',paint:{'line-color':dark?'#e1eaff':'#976000','line-width':3,'line-dasharray':[3,2]}});marker?.remove();const el=document.createElement('span');el.className='map-wpt-pill';el.textContent=alternate.icao+' · ALTN';marker=new Marker({element:el}).setLngLat([alternate.lon,alternate.lat]).addTo(map);}
  if(showProcedures&&segments.length){map.addSource(ids[1],{type:'geojson',data:{type:'FeatureCollection',features:segments.map(s=>({type:'Feature',properties:{kind:s.kind},geometry:{type:'LineString',coordinates:s.coordinates}}))}});map.addLayer({id:ids[1],source:ids[1],type:'line',paint:{'line-color':['match',['get','kind'],'SID',dark?'#77d5e8':'#006c82',dark?'#ff8299':'#b32343'],'line-width':4}});}
 };const schedule=()=>{if(map.getLayer('planned-route-line'))sync();else map.once('style.load',sync);};schedule();map.on('style.load',schedule);return()=>{marker?.remove();map.off('style.load',sync);map.off('style.load',schedule);if(map.getStyle())for(const id of ids){if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}};
 },[map,alternate,segments,dark,showAlternate,showProcedures]);
 return <div className="map-route-options">{desktop&&enabled&&<LocalNavigationLayer map={map} live={live} source={source} icao={icao} status={setStatus}/>}<button type="button" className="map-pill-btn" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>Route layers</button>{open&&<section aria-label="Route layers">{desktop&&<><label><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>Local navigation</label><label>Data source <select value={source} onChange={e=>{const s=e.target.value as NavSource;setSource(s);localStorage.setItem("sim-map-source",s);window.dispatchEvent(new Event("opensim:nav-source"));}}><option value="auto">Automatic · MSFS first</option><option value="local">Little Navmap navigation</option><option value="scenery">Little Navmap simulator database</option><option value="ground">Simulator scenery only</option></select></label>{enabled&&<small>{status}</small>}</>}<label><input type="checkbox" checked={showAlternate} onChange={e=>setShowAlternate(e.target.checked)}/>Alternate · {dispatch.alternate_icao??'not filed'}</label><small>{alternate?(alternate.direct?'Dashed amber · direct reference; alternate route not supplied.':'Dashed amber · filed alternate route.'):'Alternate coordinates not available in dispatch or the local airport pack.'}</small><label><input type="checkbox" checked={showProcedures} onChange={e=>setShowProcedures(e.target.checked)}/>SID / STAR</label><small>SID {dispatch.simbrief.sid??'not filed'} · STAR {dispatch.simbrief.star??'not filed'}</small><small>{localSegments.length?'Cyan SID / rose STAR · includes local database fix legs. Gaps indicate unavailable leg geometry.':filed.length?'Cyan SID / rose STAR · filed SimBrief legs.':'No matched procedure legs available.'}</small></section>}</div>;
}
