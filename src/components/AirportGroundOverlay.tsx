import {recordClearanceEdit} from "../services/clearanceSync";
import {autoSaveClearance,clearanceScope,clearanceState,runwayId} from '../services/flightWorkspace';
import {taxiProgress,taxiNetwork,suggestTaxi,taxiOrigin,type TaxiMapRoute} from '../services/taxiRoute';
import {Layers, Scan} from "lucide-react";
import {useEffect,useMemo,useRef,useState} from "react";
import * as maplibregl from "maplibre-gl";
import {fetchGroundLayout,groundExtent,groundLayers,type GroundLayout,type GroundLayer} from "../services/groundLayout";
const groundColors = {
 dark: { runways:"#e1eaff", taxiways:"#ffbf46", stands:"#84c959", helipads:"#ff8299", aprons:"#415772" },
 light: { runways:"#283957", taxiways:"#230c93", stands:"#397624", helipads:"#b32343", aprons:"#b2c8dc" },
};

import {SurfacePanel} from "./SurfacePanel";
export function AirportGroundOverlay({span,contacts,onFit,map,icao,apiBase,apiKey,dark,position,provided,workspaceKey,inbound,taxiView}:{span?:number;contacts?:[number,number][];onFit?:()=>void;position?:[number,number]|null;provided?:GroundLayout|null;workspaceKey?:string;inbound:boolean;taxiView?:TaxiMapRoute|null;map:maplibregl.Map|null;icao:string;apiBase:string;apiKey:string;dark:boolean}){
 const [layout,setLayout]=useState<GroundLayout|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(""),[retry,setRetry]=useState(0);
 const [visible,setVisible]=useState<Record<GroundLayer,boolean>>({runways:true,taxiways:true,stands:true,helipads:true,aprons:true});
 const [rendered,setRendered]=useState(false);
 const markers=useRef<maplibregl.Marker[]>([]);
 useEffect(()=>{if(provided){setLayout(provided);setError("");setLoading(false);return;}const abort=new AbortController();let cancelled=false;setLayout(null);setError("");setLoading(true);const timeout=setTimeout(()=>{if(!cancelled){abort.abort();setError("Ground layout request timed out. Retry when connected.");setLoading(false);cancelled=true;}},20000);
 if("__TAURI_INTERNALS__" in window){setLoading(provided===undefined);setError(provided===null?"No local airport layout available.":"");clearTimeout(timeout);return()=>abort.abort();}
 if(!apiBase||!apiKey){setLoading(false);setError("Connect to the airline to load recorded taxiways and stands.");clearTimeout(timeout);return()=>abort.abort();}
 fetchGroundLayout(apiBase,apiKey,icao,abort.signal).then(result=>{if(!cancelled)setLayout(result);}).catch(error=>{if(!cancelled)setError(error instanceof Error?error.message:"Ground layout unavailable.");}).finally(()=>{if(!cancelled)setLoading(false);clearTimeout(timeout);});return()=>{cancelled=true;abort.abort();clearTimeout(timeout);};},[icao,apiBase,apiKey,retry,provided]);
 useEffect(()=>{setRendered(false);if(!map||!layout||layout.icao!==icao)return;const prefix="airport-ground-";let removed=false;
 const clearMarkers=()=>{markers.current.forEach(marker=>marker.remove());markers.current=[];};
 const labels=()=>{clearMarkers();if(removed||map.getZoom()<13)return;const bounds=map.getBounds(),names=new Set<string>();let count=0;
 for(const layer of ["runways","taxiways","stands"] as const){if(!visible[layer])continue;for(const feature of layout.layers[layer]){if(count>=80)break;const name=String(feature.properties?.name??"");if(!name||names.has(`${layer}:${name}`))continue;const geometry=feature.geometry;const coordinate=geometry.type==="Point"?geometry.coordinates:geometry.type==="LineString"?geometry.coordinates[Math.floor(geometry.coordinates.length/2)]:null;if(!coordinate||!bounds.contains([coordinate[0],coordinate[1]]))continue;names.add(`${layer}:${name}`);count++;const el=document.createElement("span");el.className="ground-feature-label";el.style.color=groundColors[dark?"dark":"light"][layer];el.textContent=name;el.title=`${layer}: ${name}`;markers.current.push(new maplibregl.Marker({element:el,anchor:"center"}).setLngLat([coordinate[0],coordinate[1]]).addTo(map));}}};
 // Both sources have centre lines. Give the active airport's local taxi network priority.
 const extent=groundExtent(layout);
 const maskTaxiways=()=>{
   if(!visible.taxiways||!layout.layers.taxiways.length||!extent||!map.getLayer("aeroway-line"))return;
   const [[w,s],[e,n]]=extent, pad=.003;
   const airport={type:"Polygon" as const,coordinates:[[[w-pad,s-pad],[e+pad,s-pad],[e+pad,n+pad],[w-pad,n+pad],[w-pad,s-pad]]]};
   map.setPaintProperty("aeroway-line","line-opacity",["case",["all",["in",["get","class"],["literal",["taxiway","taxilane"]]],["within",airport]],0,1]);
 };
 const draw=()=>{if(removed)return;maskTaxiways();for(const layer of ["aprons","runways","taxiways","helipads","stands"] as const){const id=prefix+layer;if(!map.getSource(id))map.addSource(id,{type:"geojson",data:{type:"FeatureCollection",features:layout.layers[layer]}});if(map.getLayer(id))continue;
 const color=groundColors[dark ? "dark" : "light"][layer];
 if(layer==="aprons")map.addLayer({id,source:id,type:"fill",paint:{"fill-color":color,"fill-opacity":.45},layout:{visibility:visible[layer]?"visible":"none"}});
 else if(layer==="stands"||layer==="helipads")map.addLayer({id,source:id,type:"circle",paint:{"circle-radius":4,"circle-color":color},layout:{visibility:visible[layer]?"visible":"none"}});
 else map.addLayer({id,source:id,type:"line",paint:{"line-color":color,"line-width":layer==="runways"?5:2},layout:{visibility:visible[layer]?"visible":"none"}});
 }setRendered(true);labels();};
 if(map.getLayer("planned-route-line"))draw();map.on("style.load",draw);map.on("load",draw);map.on("moveend",labels);
 return()=>{removed=true;map.off("style.load",draw);map.off("load",draw);map.off("moveend",labels);clearMarkers();try{if(map.getLayer("aeroway-line"))map.setPaintProperty("aeroway-line","line-opacity",1);for(const layer of [...groundLayers].reverse()){const id=prefix+layer;if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}}catch{/* Map may already have been disposed by its parent. */}};
 },[map,layout,dark,visible,icao]);
 const current=layout?.icao===icao ? layout : null;
 const [revision,refresh]=useState(0);
 useEffect(()=>{
   const changed=()=>refresh(n=>n+1);
   window.addEventListener('opensim:taxi-change',changed);
   return ()=>window.removeEventListener('opensim:taxi-change',changed);
 },[]);
 const network=useMemo(()=>current && taxiNetwork(current),[current]);
 const route=useMemo(()=>{
   if(taxiView?.icao===icao && taxiView.inbound===inbound)return taxiView;
   if(!workspaceKey || !network)return null;
   try {
     const {draft}=clearanceState(localStorage,clearanceScope(workspaceKey,inbound?'taxiIn':'taxiOut'));
     const text=inbound?draft.taxiDetail:draft.instruction;
     if(!text.trim())return null;
     const gate=inbound?draft.instruction:draft.taxiDetail;
     const path=suggestTaxi(network,inbound,gate,runwayId(draft.runway),taxiOrigin(draft.taxiOrigin),text);
     return path.coordinates?{coordinates:path.coordinates,segments:path.segments,label:path.names.join(' '),preview:false}:null;
   } catch {return null;}
 },[network,workspaceKey,inbound,icao,taxiView,revision]);
 const [placing,setPlacing]=useState(false);
 const [markerError,setMarkerError]=useState('');
 const stage=inbound?'taxiIn':'taxiOut';
 const pathKey=route && JSON.stringify([icao,route.coordinates[0],route.coordinates[route.coordinates.length-1],route.label]);
 const hold=useMemo(()=>{
   try{
     if(!workspaceKey || !pathKey)return null;
     const stored=JSON.parse(clearanceState(localStorage,clearanceScope(workspaceKey,stage)).draft.holdShort);
     return stored.path===pathKey?taxiOrigin(JSON.stringify(stored.point)):null;
   }catch{return null;}
 },[workspaceKey,pathKey,stage,revision]);
 function saveHold(point:[number,number]|null){
   if(!workspaceKey)return;
   try{
     const key=clearanceScope(workspaceKey,stage);
     const {value,draft}=clearanceState(localStorage,key);
     const next=autoSaveClearance(localStorage,key,value,{...draft,holdShort:point?JSON.stringify({path:pathKey,point}):''});
     recordClearanceEdit(workspaceKey,stage,draft,next.draft);
     window.dispatchEvent(new CustomEvent('clearance-received',{detail:key}));
     window.dispatchEvent(new Event('opensim:taxi-change'));setMarkerError('');
   }catch{setMarkerError('Hold-short point could not be saved.');}
   setPlacing(false);
 }
 useEffect(()=>{
   if(!map || !placing || !pathKey)return;
   const click=(e:maplibregl.MapMouseEvent)=>saveHold([e.lngLat.lng,e.lngLat.lat]);
   map.on('click',click);return ()=>{map.off('click',click);};
 },[map,placing,pathKey]);
 useEffect(()=>{
   if(!map || !hold || route?.preview)return;
   const el=document.createElement('span');el.textContent='Hold short';el.style.cssText='background:#ffbf46;color:#172a42;padding:3px 6px;border-radius:4px;font-weight:700';
   const pin=new maplibregl.Marker({element:el,anchor:'bottom'}).setLngLat(hold).addTo(map);
   return ()=>{pin.remove();};
 },[map,hold,route?.preview]);
 const progress=useMemo(()=>network && route && !route.preview && position ? taxiProgress(network,route,position):null,
   [network,route,position?.[0],position?.[1]]);
 function fitTaxi(){
   if(!map||!route)return;
   const bounds=new maplibregl.LngLatBounds();
   for(const p of route.coordinates)bounds.extend(p);
   onFit?.();
   map.fitBounds(bounds,{padding:65,maxZoom:18,duration:0});
 }
 useEffect(()=>{
   if(!map || !route || !rendered)return;
   const id='airport-taxi-route';
   const coords=route.coordinates;
   function drawRoute(){
     if(!map || map.getSource(id))return;
     map.addSource(id,{type:'geojson',data:{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:coords}}});
     for(const halo of [true,false]){
       map.addLayer({id:halo?id+'-halo':id,source:id,type:'line',layout:{'line-join':'round','line-cap':'round'},
         paint:{'line-color':halo?'#140e33':'#46e7ff','line-width':halo?9:5,...(route?.preview?{'line-dasharray':[2,2]}:{})}});
     }
     map.addSource(id+'-ends',{type:'geojson',data:{type:'FeatureCollection',features:[coords[0],coords[coords.length-1]].map((coordinates,i)=>({
       type:'Feature',properties:{color:i?'#84c959':'#ffbf46'},geometry:{type:'Point',coordinates}
     }))}});
     map.addLayer({id:id+'-ends',source:id+'-ends',type:'circle',paint:{'circle-color':['get','color'],'circle-radius':6,'circle-stroke-width':2,'circle-stroke-color':'#140e33'}});
   }
   drawRoute();
   map.on('style.load',drawRoute);
   const frame=requestAnimationFrame(fitTaxi);
   return ()=>{
     cancelAnimationFrame(frame);
     map.off('style.load',drawRoute);
     try {
       for(const name of [id+'-ends',id,id+'-halo'])if(map.getLayer(name))map.removeLayer(name);
       for(const name of [id+'-ends',id])if(map.getSource(name))map.removeSource(name);
     } catch { /* Parent disposed the map. */ }
   };
 },[map,route,rendered,visible,dark]);
 useEffect(()=>{
   if(!map || !rendered || !progress)return;
   const id='airport-taxi-current';
   const draw=()=>{
     if(map.getSource(id))return;
     map.addSource(id,{type:'geojson',data:{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:progress.coordinates}}});
     map.addLayer({id,source:id,type:'line',paint:{'line-color':'#84c959','line-width':6}});
   };
   draw(); map.on('style.load',draw);
   return ()=>{map.off('style.load',draw);try{if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}catch{}};
 },[map,rendered,progress,visible,dark]);
 const available=current && groundLayers.some(layer=>current.layers[layer].length>0);
 const notice=error ? "Unavailable" : loading || !current ? "Loading…" : !available ? "No data" :
   !rendered ? "Drawing…" : current.truncated.length || current.excluded ? "Partial" : "";
 return <div className="ground-data-panel">
   {current && position && <SurfacePanel layout={current} position={position} contacts={contacts??[]} span={span} hold={route&&!route.preview?hold:null} onFit={onFit} map={map}/>}
   {route && <button type="button" className="map-pill-btn" onClick={fitTaxi} title="Fit taxi path · simulator reference only" style={{maxWidth:'15rem',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{route.preview?'Preview':inbound?'Taxi in':'Taxi out'} · {route.label}</button>}
   {progress && <span className="map-pill-btn">On {progress.current}{progress.next?' · '+(progress.turn?progress.turn+' onto ':'Next ')+progress.next+' in '+progress.nextM+' m':' · final taxiway'} · {progress.remainingM} m left</span>}
   {route && !route.preview && <button className="map-pill-btn" type="button" onClick={()=>setPlacing(p=>!p)}>{placing?'Tap hold point · cancel':hold?'Move hold short':'Mark hold short'}</button>}
   {hold && !route?.preview && <button className="map-pill-btn" type="button" onClick={()=>saveHold(null)}>Clear hold</button>}
   {markerError && <span role="alert">{markerError}</span>}
   <details key={icao}>
     <summary>
       <Layers size={15} aria-hidden="true"/>{icao} ground
       {notice && <span role="status">{notice}</span>}
     </summary>
     <div className="ground-info">
       {error ? <>
         <p>{error}</p>
         <button type="button" className="map-pill-btn" onClick={()=>setRetry(v=>v+1)}>Retry ground layout</button>
       </> : current && <>
         {available ? <div className="ground-layer-switches">
           {groundLayers.map(layer=><label key={layer}>
             <i style={{background:groundColors[dark?"dark":"light"][layer]}}/>
             {layer} ({current.layers[layer].length})
             <input type="checkbox" checked={visible[layer]} onChange={event=>setVisible(old=>({...old,[layer]:event.target.checked}))}/>
           </label>)}
         </div> : <p>No recorded airport geometry available.</p>}
         {current.source && <p>{current.source.provider} · {current.source.cycle ? "AIRAC "+current.source.cycle : "Cycle unknown"}
           {current.source.loadedAt && <span> · Loaded {current.source.loadedAt}</span>}</p>}
         {current.truncated.length>0 && <p>Source limits reached: {current.truncated.join(", ")}.</p>}
         {current.excluded>0 && <p>{current.excluded} invalid features omitted.</p>}
       </>}
       <p>Recorded scenery may differ from the simulator. No taxi clearance or route is assigned.</p>
     </div>
   </details>
   {available && <button className="ground-fit" type="button" aria-label="Fit airport geometry" title="Fit airport geometry"
     onClick={()=>{const extent=groundExtent(current);if(map&&extent)onFit?.();if(map&&extent)map.fitBounds(extent,{padding:50,maxZoom:16,duration:0});}}>
     <Scan size={16}/>
   </button>}
 </div>;
}
