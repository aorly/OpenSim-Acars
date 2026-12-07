import {useEffect,useState} from "react";
import {Marker,Popup,type Map as AviationMap} from "maplibre-gl";
import {fetchWindField,windBarbSvg,windGrid,windLevels,type WindField} from "../services/windBarbs";
const utc=(time:number|string)=>new Date(time).toLocaleString('en-GB',{timeZone:'UTC',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})+' UTC';
export function WindBarbs({map,dark}:{map:AviationMap|null;dark:boolean}) {
 const [enabled,setEnabled]=useState(false),[level,setLevel]=useState(250),[hours,setHours]=useState(0),[refresh,setRefresh]=useState(0);
 const [response,setField]=useState<WindField|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 const field=response?.level===level?response:null;
 useEffect(()=>{
  let disposed=false;setField(null);setError('');setLoading(false);if(!enabled||!map)return;
  setLoading(true);const load=()=>{const b=map.getBounds(),valid=Math.round(Date.now()/3600000)*3600000+hours*3600000;
  void fetchWindField(windGrid(b.getWest(),b.getSouth(),b.getEast(),b.getNorth()),level,valid).then(data=>{if(!disposed)setField(data);}).catch(()=>{if(!disposed)setError('Winds unavailable at this level/time. Try Update area or another level.');}).finally(()=>{if(!disposed)setLoading(false);});};
  if(map.loaded()&&!map.isMoving())load();else map.once('idle',load);
  return()=>{disposed=true;map.off('idle',load);};
 },[map,enabled,level,hours,refresh]);
 useEffect(()=>{
  if(!map||!enabled||!field)return;let popup:Popup|undefined;
  const markers=field.points.map(point=>{
   const title=`${String(Math.round(point.direction)%360).padStart(3,'0')}° true / ${Math.round(point.speed)} kt · ${windLevels.find(l=>l.value===level)?.label} · ${utc(field.valid)}`;
   const element=document.createElement('button');element.type='button';element.className=`wind-barb ${dark?'dark':'light'}`;element.title=title;element.setAttribute('aria-label',title);element.innerHTML=windBarbSvg(point.speed,point.latitude<0);
   element.onclick=event=>{event.stopPropagation();popup?.remove();const body=document.createElement('p');body.textContent=title+' · NOAA GFS via Open-Meteo forecast';popup=new Popup({className:'weather-popup',maxWidth:'290px'}).setLngLat([point.longitude,point.latitude]).setDOMContent(body).addTo(map);};
   return new Marker({element,rotation:point.direction,rotationAlignment:'map',pitchAlignment:'map'}).setLngLat([point.longitude,point.latitude]).addTo(map);
  });return()=>{markers.forEach(m=>m.remove());popup?.remove();};
 },[map,enabled,field,level,dark]);
 return <section><label className="weather-layer-choice"><span>Wind barbs</span><input type="checkbox" checked={enabled} onChange={event=>setEnabled(event.target.checked)}/></label>{enabled&&<>
  <label className="weather-forecast">Wind level<select aria-label="Wind level" value={level} onChange={e=>setLevel(Number(e.target.value))}>{windLevels.map(l=><option key={l.value} value={l.value}>{l.label}</option>)}</select></label>
  <label className="weather-forecast">Valid time<select aria-label="Wind forecast time" value={hours} onChange={e=>{setField(null);setHours(Number(e.target.value));}}>{[0,3,6,12,24].map(h=><option key={h} value={h}>{h?`+${h} hours`:'Nearest hour'}</option>)}</select></label>
  <button type="button" className="map-pill-btn" disabled={loading} onClick={()=>setRefresh(v=>v+1)}>Update area</button>
  <div className="weather-feed-state" role="status">{loading&&<span>Loading winds…</span>}{error&&<span className="weather-error">{error}</span>}{field&&<><strong>{field.points.length} wind samples · {utc(field.valid)}</strong><span>Retrieved {utc(field.retrieved)}</span>{field.missing>0&&<span>{field.missing} samples unavailable or below terrain.</span>}</>}</div>
  <small>Pan, then Update area. Short barb 5 kt · long 10 kt · pennant 50 kt · circle calm (under 2.5 kt). Shaft points into the wind. Heights are approximate pressure levels, not aircraft altitude.</small><p><a href="https://open-meteo.com/" target="_blank" rel="noreferrer">NOAA GFS via Open-Meteo · CC BY 4.0 ↗</a></p><small>Model forecast, not simulator weather. Free API is for non-commercial use; limits apply.</small>
 </>}</section>;
}
