import {useMemo,useState} from 'react';
import type {GroundLayout} from '../services/groundLayout';
import {runwayId,type Clearance} from '../services/flightWorkspace';
import {taxiNetwork,suggestTaxi,taxiOrigin,type TaxiMapRoute} from '../services/taxiRoute';
import type {SimSnapshot} from '../types/acars';

export function TaxiPlanner({inbound,icao,layout,sim,demo,retry,draft,edit,update,onClose}:{
  inbound:boolean;icao:string;layout:GroundLayout|null|undefined;sim:SimSnapshot;demo:boolean;
  update:(value:Clearance)=>void;onClose:()=>void;retry:()=>void;draft:Clearance;edit:(key:keyof Clearance,value:string)=>void
}){
  // Preserve the original instruction field from earlier taxi cards.
  const gateKey=inbound?'instruction':'taxiDetail',routeKey=inbound?'taxiDetail':'instruction';
  const gate=draft[gateKey],route=draft[routeKey];
  const network=useMemo(()=>layout && taxiNetwork(layout),[layout]);
  const live=sim.connected && sim.on_ground && Number.isFinite(sim.lon) && Number.isFinite(sim.lat);
  const [useStand,setUseStand]=useState(!inbound && draft.taxiOrigin==='stand');
  const position=live && !useStand ? [sim.lon,sim.lat] as [number,number] : null;
  const result=useMemo(()=>network && suggestTaxi(network,inbound,gate,runwayId(draft.runway),position),
    [network,inbound,gate,draft.runway,live,useStand,sim.lon,sim.lat]);
  const saved=useMemo(()=>network && route.trim() ? suggestTaxi(network,inbound,gate,runwayId(draft.runway),
    draft.taxiOrigin?taxiOrigin(draft.taxiOrigin):position,route):null,[network,inbound,gate,draft.runway,draft.taxiOrigin,route,sim.lon,sim.lat,useStand,live]);
  function setRoute(text:string,replace=false){
    const origin=position?JSON.stringify(position):inbound?'':'stand';
    update({...draft,[routeKey]:text,taxiOrigin:text.trim()?(!replace && draft.taxiOrigin || origin):''});
  }
  function showMap(path:TaxiMapRoute['coordinates'],label:string,preview:boolean){
    window.dispatchEvent(new CustomEvent<TaxiMapRoute>('opensim:taxi-map',{detail:{icao,inbound,coordinates:path,segments:preview?result?.segments:saved?.segments,label,preview}}));
    onClose();
  }
  const background=useMemo(()=>network?.edges.map(e=>'M'+network.nodes[e.a].join(' ')+'L'+network.nodes[e.b].join(' ')).join(''),[network]);
  const names=result?.names?.join(' ');
  const changedStart=live && !inbound && (draft.taxiOrigin==='stand')!==useStand;
  const offerSuggestion=names!==route || !saved?.path || !draft.taxiOrigin || changedStart;
  return <section className="taxi-planner" aria-label={icao+' taxi planner'}>
    <div className="taxi-source">
      <strong>{icao} · {inbound?'Taxi in':'Taxi out'}</strong>
      {network && <small>{layout?.source?.provider || 'Airport layout'} {layout?.source?.cycle} · {network.taxiways.length} taxiways · {network.gates.length} stands</small>}
    </div>
    {!network && <p>{demo?'Demo · manual entry':layout===undefined?'Loading airport layout…':'Ground data unavailable. Use manual entry.'}
      {!demo && layout===null && <button className="efb-pill-btn" type="button" onClick={retry}>Retry</button>}</p>}
    {network && !network.nodes.length && <p>No recorded taxi paths. Enter the route manually.</p>}
    {layout?.truncated.length ? <small>Partial airport layout</small>:null}
    <div className="clearance-fields">
      <label className="field">{inbound?'Arrival':'Departure'} gate / stand
        <input list="atc-gates" autoComplete="off" maxLength={100} value={gate} onChange={e=>edit(gateKey,e.target.value)}/>
        <datalist id="atc-gates">{network?.gates.map(id=><option key={id} value={id}/>)}</datalist>
      </label>
      <label className="field">Add taxiway
        <select value="" disabled={!network?.taxiways.length} onChange={e=>setRoute([route.trim(),e.target.value].filter(Boolean).join(' '))}>
          <option value="" disabled>Choose…</option>
          {network?.taxiways.map(name=><option key={name}>{name}</option>)}
        </select>
      </label>
    </div>
    <label className="field">Taxi route<input value={route} maxLength={220} placeholder="Enter or add taxiways" onChange={e=>setRoute(e.target.value)}/></label>
    {!inbound && live && <label className="field">Start from
      <select value={useStand?'stand':'aircraft'} onChange={e=>setUseStand(e.target.value==='stand')}>
        <option value="aircraft">Live aircraft position</option>
        <option value="stand">Selected departure stand</option>
      </select>
    </label>}
    {saved?.coordinates && <button type="button" className="efb-pill-btn" onClick={()=>showMap(saved.coordinates,saved.names.join(' '),false)}>Show taxi route on map</button>}
    {saved?.error && <small role="status">Entered route unavailable on map. {saved.error}</small>}
    {result?.error && <p>{result.error}</p>}
    {network && result?.path && <div className="taxi-suggestion">
      <strong>{result.from} → {result.to} · {result.metres} m</strong>
      <TaxiSketch path={result.path} background={background}/>
      <div className="taxi-source"><b>{names||'Unnamed paths'}</b>
      {names && offerSuggestion && <button type="button" className="efb-pill-btn" onClick={()=>setRoute(names,true)}>{route?'Replace route':'Use route'}</button>}</div>
      {offerSuggestion && <button type="button" className="efb-pill-btn" onClick={()=>showMap(result.coordinates,names||'Unnamed paths',true)}>Preview suggestion on map</button>}
      <small>Gold start · green end · north up. Simulator suggestion only. Verify crossings, holds and restrictions with ATC.</small>
    </div>}
  </section>;
}

function TaxiSketch({path,background}:{path:[number,number][];background?:string}){
  const xs=path.map(p=>p[0]),ys=path.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys);
  const width=Math.max(...xs)-x,height=Math.max(...ys)-y;
  const unit=Math.max(1,width/310,height/115);
  return <svg viewBox={[(x+width/2)-170*unit,-(y+height/2)-70*unit,340*unit,140*unit].join(' ')}
    role="img" aria-label="Suggested taxi path, north up">
    <g transform="scale(1 -1)" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={background} stroke="currentColor" opacity=".22" strokeWidth={unit*1.6}/>
      <polyline points={path.map(p=>p.join(',')).join(' ')} stroke="var(--pilot-selected-ink)" strokeWidth={unit*4}/>
      {[path[0],path[path.length-1]].map(([cx,cy],i)=><circle key={i} cx={cx} cy={cy} r={unit*5} fill={i?'var(--moss-green)':'var(--sunflower-gold)'} stroke="currentColor" strokeWidth={unit*1.5}/>)}
    </g>
  </svg>;
}
