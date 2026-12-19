import {useState} from 'react';
import {ArrowLeft, Navigation, Wind} from 'lucide-react';
import type {ActiveDispatch, SimSnapshot} from '../types/acars';
import {runwayGeometry, runwayId, approachWind, configurationReading} from '../services/approach';
import type {MetarEntry} from '../services/metarService';
import {metarObservation} from './flightOverview';

import { finalMonitor } from "../services/performance";
export function ApproachWorkspace({phase,dispatch,sim,reports,demo,onClose}:{phase?:import("../types/acars").FlightPhase;dispatch:ActiveDispatch;sim:SimSnapshot;reports:MetarEntry[];demo:boolean;onClose:()=>void}) {
  const monitor=finalMonitor(sim,phase??"boarding",!!phase);
  const runways = (dispatch.arrival.runways ?? []).filter(r => runwayGeometry(r));
  const planned = runways.find(r => runwayId(r.ident) === runwayId(dispatch.simbrief.arrival_rwy ?? ''));
  const [selected,setSelected] = useState(planned?.ident ?? (runways.length === 1 ? runways[0].ident : ''));
  const runway = runways.find(r => r.ident === selected);
  const geometry = runway ? runwayGeometry(runway, sim.connected && sim.metric_availability?.lat !== false && sim.metric_availability?.lon !== false ? sim : undefined) : null;
  const wind = geometry ? approachWind(sim, geometry.bearingTrue) : null;
  const report = reports.find(r => r.icao === dispatch.arrival.icao);
  const observed = report ? metarObservation(report.raw, Date.parse(report.fetchedAt)) : null;
  const point = geometry?.alongM != null && geometry.rightM != null ? {x:250+geometry.rightM/1852*44,y:145-geometry.alongM/1852*44} : null;
  const inFrame = point && point.x>30 && point.x<470 && point.y>30 && point.y<600;
  const headingKnown = sim.connected && sim.metric_availability?.heading_true !== false && Number.isFinite(sim.heading_true);
  const metric = (key:keyof SimSnapshot,unit:string) => sim.connected && sim.metric_availability?.[key] !== false && typeof sim[key] === 'number' && Number.isFinite(sim[key]) ? `${Math.round(sim[key] as number)} ${unit}` : 'Not recorded';
  return <section className="approach-workspace" aria-label="Approach workspace">
    <header className="workspace-page-heading"><div><h1>{dispatch.arrival.icao} approach</h1><p>{demo?'Demo · synthetic session':'Simulator readings'} · geometry calculated from supplied runway endpoints</p></div><button type="button" className="btn btn-secondary" onClick={onClose}><ArrowLeft size={16}/>Back to flight</button></header>
    <div className="approach-layout"><section className="approach-plan"><div className="approach-runway-choice"><label htmlFor="approach-runway">Landing runway</label><select id="approach-runway" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Choose a supplied runway</option>{runways.map(r=><option key={r.ident} value={r.ident}>RWY {r.ident}{r===planned?' · filed in OFP':''}</option>)}</select></div>
      {geometry ? <><svg className="approach-diagram" viewBox="0 0 500 630" role="img" aria-label={`Runway-relative plan for ${runway!.ident}. ${inFrame?'Aircraft position shown.':'Aircraft outside the view or unavailable.'}`}>
        <text x="22" y="27">RWY {runway!.ident} · {Math.round(geometry.bearingTrue)}° TRUE</text><text x="22" y="49">Runway-relative plan · NM</text>
        <path className="approach-extension" d="M250 145V585"/>
        {[0,2,4,6,8,10].map(n=><g key={n}><path className="approach-range" d={`M40 ${145+n*44}H460`}/><text x="22" y={149+n*44}>{n}</text></g>)}
        <path className="approach-runway" d={`M250 145V${145-geometry.lengthM/1852*44}`}/><path className="approach-threshold" d="M234 145H266"/>
        <text x="272" y="149">Threshold</text><text x="270" y={Math.max(69,145-geometry.lengthM/1852*44-10)}>{Math.round(geometry.lengthM)} m</text>
        {inFrame && point && <g className="approach-aircraft" transform={`translate(${point.x} ${point.y}) rotate(${headingKnown?sim.heading_true-geometry.bearingTrue:0})`}><path d="M0 -12L5 0L13 5V8L3 5L2 12H-2L-3 5L-13 8V5L-5 0Z"/></g>}
        <text x="80" y="615">LEFT</text><text x="350" y="615">RIGHT</text>
      </svg><p className="approach-caption">{!sim.connected?'Simulator disconnected.':!point?'Position unavailable or more than 30 NM from threshold.':!inFrame?'Aircraft is outside this 10 NM plan view.':'Aircraft plotted from simulator latitude/longitude.'} Runway width is symbolic. No localizer or glideslope signal is implied.</p></> : <div className="approach-empty"><Navigation size={32}/><h2>{runways.length?'Choose your landing runway':'Runway geometry unavailable'}</h2><p>{runways.length?'The filed runway is a planning choice. Verify the runway in use.':'This dispatch did not supply valid runway endpoints. Aircraft configuration remains available.'}</p></div>}
    </section><div className="approach-readings">
      <section><h2>Position & wind</h2><dl className="approach-facts"><div><dt>Threshold position · calculated</dt><dd>{geometry?.alongM != null ? `${(Math.abs(geometry.alongM)/1852).toFixed(2)} NM ${geometry.alongM<0?'before':'past'} threshold`:'Not available'}</dd></div><div><dt>Centerline offset · calculated</dt><dd>{geometry?.rightM != null ? `${Math.round(Math.abs(geometry.rightM))} m ${Math.abs(geometry.rightM)<.5?'on centerline':geometry.rightM>0?'right':'left'}`:'Not available'}</dd></div><div><dt>Along-runway wind · calculated</dt><dd>{wind?`${Math.abs(wind.headwind).toFixed(0)} kt ${wind.headwind>=0?'headwind':'tailwind'}`:'Not recorded'}</dd></div><div><dt>Crosswind · calculated</dt><dd>{wind?`${Math.abs(wind.fromRight).toFixed(0)} kt from ${Math.abs(wind.fromRight)<.5?'calm crosswind':wind.fromRight>0?'right':'left'}`:'Not recorded'}</dd></div></dl><p className="approach-caption"><Wind size={14}/> Components use simulator wind and true runway bearing. No wind limits are inferred.</p></section>
      <section><h2>Aircraft · measured</h2>
      {monitor.approach && <div role="status" className="guide-monitor"><b>Final 1,000 ft · simulation cues</b>
      <span>{monitor.flags.join(" · ") || (monitor.missing.length?"Partial monitoring":"No tracked warning")}</span>
      {!!monitor.missing.length && <small>Unavailable · {monitor.missing.join(", ")}</small>}</div>}<dl className="approach-facts">{[['Height AGL',metric('altitude_agl_ft','ft')],['IAS',metric('ias_kt','kt')],['Vertical speed',metric('vs_fpm','ft/min')],['Gear handle',configurationReading(sim,'gear_down','Down selected','Up selected')],['Flap position',metric('flaps_pct','%')],['Spoilers armed',configurationReading(sim,'spoilers_armed','Armed','Not armed')],['Autobrake',metric('autobrake_level','(raw setting)')]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl><p className="approach-caption">Reported positions are not a landing-configuration approval. Autobrake values are aircraft-specific; gear handle position does not prove down-and-locked indications.</p></section>
      <details className="approach-weather"><summary>Airport report · {observed?new Date(observed.iso).toLocaleTimeString('en-GB',{timeZone:'UTC'})+' UTC':'time unavailable'}</summary><p>{report?.source??'No source'} · {observed && Date.now()-Date.parse(observed.iso)>90*60000?'Older observation':'Check the original observation time'}</p><pre>{report?.raw??'No report loaded. Refresh airport weather in Briefing.'}</pre></details>
    </div></div>
  </section>;
}
