import {useEffect,useMemo,useState} from "react";
import type {Map as GLMap,GeoJSONSource} from "maplibre-gl";
import type {GroundLayout} from "../services/groundLayout";
import {surfaceSummary} from "../services/surface";
type XY=[number,number];
export function SurfacePanel({layout,position,contacts,span,hold,map,onFit}:{layout:GroundLayout;position:XY;contacts:XY[];span?:number|null;hold?:XY|null;map:GLMap|null;onFit?:()=>void}){
 const [filter,setFilter]=useState(false);
 const trafficKey=JSON.stringify(contacts);
 const data=useMemo(()=>surfaceSummary(layout,position,contacts,span,hold),[layout,position[0],position[1],trafficKey,span,hold]);
 useEffect(()=>{
   if(!map)return;
   const id="acars-msfs-ground-contacts";
   function draw(){
    if(!map||!map.isStyleLoaded())return;
    const geo={type:"FeatureCollection" as const,features:data.contacts.map(p=>({type:"Feature" as const,properties:{},geometry:{type:"Point" as const,coordinates:p}}))};
    const source=map.getSource(id) as GeoJSONSource|undefined;
    if(source)source.setData(geo);else map.addSource(id,{type:"geojson",data:geo});
    if(!map.getLayer(id))map.addLayer({id,type:"circle",source:id,paint:{"circle-radius":5,"circle-color":"#ffbf46","circle-stroke-width":2,"circle-stroke-color":"#172a42"}});
   }
   draw(); map.on("style.load",draw);
   return ()=>{map.off("style.load",draw);try{if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}catch{/* map disposed */}};
 },[map,trafficKey]);
 const gates=data.gates.filter(g=>!filter||g.fits===true&&!g.busy);
 return <>
  {data.holdM!=null&&data.holdM<=100&&<strong className="ops-hold" role="status">Marked hold point · {data.holdM} m straight line</strong>}
  <details className="ops-stands"><summary>Stands · {data.gates.length}</summary>
   <div className="ground-info">
    <strong>{span?span.toFixed(1)+" m wingspan":"Wingspan unknown"} · {data.contacts.length?data.contacts.length+" nearby aircraft":"No traffic reported"}</strong>
    <p>Gold dots show MSFS ground contacts. Stand diameter only. Occupancy can be incomplete.</p>
    <label><input type="checkbox" checked={filter} onChange={e=>setFilter(e.target.checked)}/> Fits span without detected traffic</label>
    {gates.slice(0,40).map((g,i)=><button type="button" className="ops-stand" key={g.name+i} onClick={()=>{onFit?.();map?.jumpTo({center:[g.pos[0],g.pos[1]],zoom:18})}}>
     <b>{g.name}</b> <span>{g.busy?"Aircraft nearby":g.fits==null?"Fit unknown":g.fits?"Fits span":"Too narrow"}{g.diameter!=null?" · Ø "+Math.round(g.diameter)+" m":""}</span><small>{g.meters} m</small>
    </button>)}
    {!gates.length&&<p>No matching stand data.</p>}
    {gates.length>40&&<small>Showing nearest 40 of {gates.length}</small>}
   </div>
  </details>
 </>;
}
