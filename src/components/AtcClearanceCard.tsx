import {invoke} from "@tauri-apps/api/core";
import {navSource} from "../services/localMapGround";
import {recordClearanceEdit} from '../services/clearanceSync';
import type {GroundLayout} from "../services/groundLayout";
import {TaxiPlanner} from "./TaxiPlanner";
import type {BackendAdapter, ClearanceNav} from "../services/acarsApi";
import {useEffect, useMemo, useState} from 'react';
import {X, RotateCcw, Radio} from 'lucide-react';
import type {ActiveDispatch, FlightPhase, SimSnapshot} from '../types/acars';
import {
  savedClearance, emptyClearance, validateClearance, clearanceComparison, clearanceState, autoSaveClearance,
  clearanceStages, clearanceStage, clearanceScope, planSuggestions, runwayId, type Clearance, type ClearanceStage
} from '../services/flightWorkspace';

type Props = {
  ground: Record<string,GroundLayout|null>; retryGround:()=>void;
  open: boolean; scope: string; phase: FlightPhase; dispatch: ActiveDispatch; adapter: BackendAdapter|null;
  sim: SimSnapshot; demo: boolean; onClose: () => void;
};
const labels = {
  altitude: 'Cleared altitude', heading: 'Heading (° magnetic)', speed: 'Speed (IAS kt)',
  squawk: 'Squawk', frequency: 'COM1 (MHz)', runway: 'Runway'
};
type Page = ClearanceStage | 'legacy';
const pages: Record<Page, {fields: (keyof typeof labels)[]; instruction: string; notes: string}> = {
  departure: {fields:['runway','squawk','altitude','frequency','heading','speed'], instruction:'SID / cleared route', notes:'Clearance limit, initial instructions'},
  taxiOut: {fields:['runway','frequency'], instruction:'Taxi route', notes:'Pushback, hold short, crossings'},
  enroute: {fields:['altitude','speed','heading','frequency','squawk'], instruction:'Route changes', notes:'Restrictions, handoff, next report'},
  arrival: {fields:['runway','frequency','altitude','speed','heading','squawk'], instruction:'STAR', notes:'Transition, vectors, landing instructions'},
  missed: {fields:['altitude','heading','speed','frequency'], instruction:'Missed approach / next fix', notes:'Climb restrictions, holding instructions'},
  taxiIn: {fields:['frequency','runway'], instruction:'Stand / gate', notes:'Exit, taxi route, crossings'},
  legacy: {fields:['altitude','heading','speed','squawk','frequency','runway'], instruction:'Route', notes:'Original flight notes'}
};

export function AtcClearanceCard({ground,retryGround,open,scope,phase,dispatch,adapter,sim,demo,onClose}:Props) {
  const live = clearanceStage(phase);
  const [manual,setManual] = useState<Page|null>(null);
  const [editing,setEditing] = useState<Page|null>(null);
  const [focused,setFocused]=useState<Page|null>(null);
  const page = editing ?? (open ? focused : null) ?? manual ?? live;
  const legacy = useMemo(()=>{
    try { return !!savedClearance(localStorage,scope).savedAt; } catch { return true; }
  },[scope]);
  const options = {...clearanceStages,...(legacy ? {legacy:'Previous notes'} : {})};
  return <aside onFocusCapture={e=>{if(e.target.matches("input,textarea"))setFocused(page);}} onBlurCapture={()=>setFocused(null)} hidden={!open} className="atc-clearance-card" aria-label="ATC clearance card">
    <header>
      <div><h2>ATC clearance</h2><p>{demo && 'Demo · '}{dispatch.callsign} · {dispatch.departure.icao} → {dispatch.arrival.icao}</p></div>
      <button type="button" className="icon-btn" aria-label="Close clearance card" onClick={onClose}><X size={18}/></button>
    </header>
    <div className="clearance-stage">
      <span><Radio size={16}/> {phase === 'boarding' ? 'Preflight / boarding' : phase.replaceAll('_',' ')}</span>
      <button type="button" disabled={!!editing} aria-pressed={!manual}
        onClick={()=>setManual(manual ? null : live)}>{manual ? 'Follow phase' : 'Auto · following'}</button>
    </div>
    <div className="clearance-pages" role="group" aria-label="Clearance stage">
      {Object.entries(options).map(([id,label])=><button type="button" key={id}
        disabled={!!editing && id!==page} aria-pressed={page===id}
        onClick={()=>setManual(id===live ? null : id as Page)}>{label}</button>)}
    </div>
    {editing && live!==page && <p role="status">Now in {clearanceStages[live]}. Retry or undo edits to switch stages.</p>}
    <ClearanceSheet scope={scope} onClose={onClose} ground={ground} retryGround={retryGround} open={open} key={page} dispatch={dispatch} adapter={open && !demo ? adapter : null} storageScope={clearanceScope(scope,page)} page={page}
      sim={sim} demo={demo} compare={open && page===live} onEdit={dirty=>setEditing(dirty ? page : null)}/>
  </aside>;
}

function useNav(adapter:BackendAdapter|null,icao:string,fix?:string) {
  const [result,setResult]=useState<ClearanceNav|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    setResult(null);
    setFailed(false);
    if(!adapter?.clearanceNav || !icao || (fix!==undefined && !/^[A-Z0-9]{2,7}$/.test(fix))) return;
    let cancelled=false;
    const timer=setTimeout(()=>{
      adapter.clearanceNav!(icao,fix).then(data=>{if(!cancelled)setResult(data);})
        .catch(()=>{if(!cancelled)setFailed(true);});
    },fix ? 350 : 0);
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[adapter,icao,fix]);
  return {result,failed};
}

function ClearanceSheet({scope,onClose,ground,retryGround,open,storageScope,page,sim,demo,compare,onEdit,dispatch,adapter}:Pick<Props,'scope'|'onClose'|'dispatch'|'adapter'|'ground'|'retryGround'|'open'> & {
  storageScope:string; page:Page; sim:SimSnapshot; demo:boolean; compare:boolean; onEdit:(dirty:boolean)=>void
}) {
  const [loaded] = useState(()=>{
    try { return {...clearanceState(localStorage,storageScope),error:''}; }
    catch { return {value:emptyClearance,draft:emptyClearance,error:'Could not read the previous clearance.'}; }
  });
  const [active,setActive]=useState(loaded.value);
  const [draft,setDraft]=useState(loaded.draft);
  const [errors,setErrors]=useState(()=>validateClearance(loaded.draft));
  const [notice,setNotice]=useState(loaded.error);
  const [reset,setReset]=useState(false);
  const [syncStatus,setSyncStatus]=useState('');
  useEffect(()=>{
    const received=(event:Event)=>{
      if((event as CustomEvent).detail!==storageScope)return;
      const next=clearanceState(localStorage,storageScope);
      setActive(next.value);setDraft(next.draft);setErrors(validateClearance(next.draft));
    };
    const status=(event:Event)=>setSyncStatus((event as CustomEvent<string>).detail);
    window.addEventListener('clearance-received',received);
    window.addEventListener('clearance-sync-status',status);
    return ()=>{window.removeEventListener('clearance-received',received);window.removeEventListener('clearance-sync-status',status);};
  },[storageScope]);
  const plan=pages[page];
  const rows=compare ? clearanceComparison(active,sim) : [];
  function update(value:Clearance) {
    setReset(false);
    setErrors(validateClearance(value));
    try {
      const next=autoSaveClearance(localStorage,storageScope,active,value);
      recordClearanceEdit(scope,page,draft,next.draft);
      setActive(next.value);
      setDraft(next.draft);
      setNotice('');
      onEdit(false);
      if(page==='departure'||page==='arrival')window.dispatchEvent(new CustomEvent('opensim:procedure-clearance',{detail:storageScope}));
      if(taxi)window.dispatchEvent(new Event('opensim:taxi-change'));
    } catch {
      setDraft(value);
      setNotice('Could not save. Previous clearance retained.');
      onEdit(true);
    }
  }
  function edit(key:keyof Clearance,value:string) { update({...draft,[key]:value}); }
  const airport=page==='departure'||page==='taxiOut'?dispatch.departure:dispatch.arrival;
  const sb=dispatch.simbrief;
  const suggestions=planSuggestions(page,sb,draft);
  const station=useNav(adapter,page==='departure'||page==='arrival'?airport.icao:'');
  const localPicker=!demo&&"__TAURI_INTERNALS__" in window&&(page==="departure"||page==="arrival");
  const [catalog,setCatalog]=useState<ClearanceNav|null>(null),[catalogError,setCatalogError]=useState("");
  useEffect(()=>{
    if(!localPicker||!open)return;
    let version=0;
    const load=()=>{const v=++version;setCatalog(null);setCatalogError("");
      invoke<ClearanceNav>("local_catalog",{choice:navSource()==="scenery"?"scenery":"local",icao:airport.icao,path:localStorage.getItem("lnm-db-path")}).then(data=>{if(v===version)setCatalog(data);},e=>{if(v===version)setCatalogError(String(e));});
    };load();window.addEventListener("opensim:nav-source",load);return()=>{version++;window.removeEventListener("opensim:nav-source",load)};
  },[airport.icao,localPicker,open]);
  const nav=localPicker?{...station.result,...catalog,sids:catalog?.sids,stars:catalog?.stars}:station.result;
  const direct=['enroute','arrival','missed','departure'].includes(page);
  const search=useNav(adapter,direct?airport.icao:'',draft.direct.trim().toUpperCase());
  const taxi=page==='taxiOut'||page==='taxiIn';
  const layout=ground[airport.icao];
  const runways=new Set([...(layout?.layers.runways??[]).flatMap(f=>String(f.properties?.name??'').split('/').map(runwayId)),...(nav?.runways??[]).map(r=>runwayId(r.name)),
    ...(airport.runways??[]).map(r=>runwayId(r.ident))].filter(Boolean));
  const effectiveRunway=runwayId(draft.runway|| (page==="arrival"?sb.arrival_rwy:sb.departure_rwy));
  const fits=(r:{runway_name?:string|null})=>!effectiveRunway || !r.runway_name || runwayId(r.runway_name)===effectiveRunway;
  const procedures=page==='departure'?nav?.sids:page==='arrival'?nav?.stars:undefined;
  const names=new Set(procedures?.filter(fits).map(r=>r.name).filter(Boolean));
  const approachName=(r:NonNullable<ClearanceNav['approaches']>[number])=>[r.type,r.arinc_name||r.runway_name].filter(Boolean).join(' ');
  const approaches=new Set(nav?.approaches?.filter(fits).map(approachName));
  const reviewRunway=runwayId(draft.runway) && (
    (procedures?.some(r=>r.name===draft.instruction) && !names.has(draft.instruction)) ||
    (page==='arrival' && nav?.approaches?.some(r=>approachName(r)===draft.approach) && !approaches.has(draft.approach))
  );
  const fixes=new Set((sb.waypoints??[]).map(w=>w.ident).filter(id=>id && !['TOC','TOD',dispatch.departure.icao,dispatch.arrival.icao].includes(id)));
  const source=nav??search.result;
  return <form onSubmit={e=>{e.preventDefault();}}>
    {Object.keys(suggestions).length>0 && <div className="clearance-plan">
      <span>Flight plan · {[suggestions.instruction,suggestions.runway && 'RWY '+suggestions.runway,
        suggestions.altitude && 'FL'+suggestions.altitude].filter(Boolean).join(' · ')}</span>
      <button type="button" className="efb-pill-btn" onClick={()=>update({...draft,...suggestions})}>Use plan</button>
    </div>}
    {!taxi && page!=='legacy' && <p>{source ? 'AIRAC '+(source.cycle ?? 'unknown') : station.failed ? 'AIRAC unavailable · manual entry' : 'Flight plan & manual entry'}
      {procedures && ' · '+names.size+(page==='arrival'?' STARs · '+approaches.size+' approaches':' SIDs')}</p>}
    {reviewRunway && <p role="status">Check the procedure. AIRAC lists it for a different runway.</p>}
    {taxi && open && <TaxiPlanner inbound={page==='taxiIn'} icao={airport.icao} layout={layout} sim={sim}
      demo={demo} retry={retryGround} draft={draft} edit={edit} update={update} onClose={onClose}/>}
    {localPicker&&<div className="clearance-fields">
      <label className="field">Cleared runway<select value={effectiveRunway} onChange={e=>{const runway=e.target.value;const valid=procedures?.some(p=>p.name===draft.instruction&&(!p.runway_name||runwayId(p.runway_name)===runway));update({...draft,runway,instruction:valid?draft.instruction:""});}}>
        <option value="">Choose runway</option>{[...new Set([...runways,effectiveRunway])].filter(Boolean).sort().map(v=><option key={v}>{v}</option>)}</select></label>
      <label className="field">{page==="departure"?"Local SID":"Local STAR"}<select disabled={!effectiveRunway||!names.size} value={names.has(draft.instruction)?draft.instruction:""} onChange={e=>update({...draft,runway:effectiveRunway,instruction:e.target.value})}><option value="">Choose procedure</option>{[...names].sort().map(v=><option key={v}>{v}</option>)}</select>
      <small role="status">{catalogError||(!effectiveRunway?"Choose a runway first.":catalog?(names.size+" procedures · Little Navmap"+(catalog.cycle?" · AIRAC "+catalog.cycle:"")):"Reading local database…")}</small></label>
    </div>}
    {!taxi && <div className="clearance-fields">
      <label className="field">{plan.instruction}
        <input list={procedures?'atc-procedures':undefined} value={draft.instruction} maxLength={220} onChange={e=>edit('instruction',e.target.value)}/>
        <datalist id="atc-procedures">{[...names].map(name=><option key={name} value={name}/>)}</datalist>
      </label>
      {page==='arrival' && <label className="field">Approach
        <input list="atc-approaches" value={draft.approach} maxLength={80} onChange={e=>edit('approach',e.target.value)}/>
        <datalist id="atc-approaches">{[...approaches].map(name=><option key={name} value={name}/>)}</datalist>
      </label>}
      {direct && <label className="field">Direct to
        <input list="atc-fixes" placeholder="Fix or ident" autoComplete="off" value={draft.direct} maxLength={30}
          onChange={e=>edit('direct',e.target.value.toUpperCase())}/>
        <datalist id="atc-fixes">
          {[...fixes].map(id=><option key={id} value={id} label="Flight plan"/>)}
          {search.result?.fixes?.map((f,i)=><option key={i} value={f.ident}
            label={[f.kind,f.region,Number(f.lat).toFixed(2),Number(f.lon).toFixed(2)].join(' · ')}/>)}
        </datalist>
        <small>{!adapter?.clearanceNav?'Flight plan fixes':search.failed?'AIRAC unavailable':search.result ? search.result.fixes?.length+' AIRAC matches':'Type 2+ characters for AIRAC'}</small>
      </label>}
    </div>}
    <datalist id="atc-runways">{[...runways].map(id=><option key={id} value={id}/>)}</datalist>
    <div className="clearance-fields">{plan.fields.filter(key=>!localPicker||key!=="runway").map(key=><div key={key} className="field">
      <label htmlFor={'clearance-'+key}>{labels[key]}</label>
      <div className="clearance-input">
        <input list={key==='runway'?'atc-runways':undefined} id={'clearance-'+key} value={draft[key]} inputMode={key==='runway'?'text':key==='frequency'?'decimal':'numeric'}
          maxLength={key==='frequency'?7:6} aria-invalid={!!errors[key]}
          aria-describedby={errors[key]?'clearance-error-'+key:undefined} onChange={e=>edit(key,e.target.value)}/>
        {key==='altitude'&&<select aria-label="Altitude reference" value={draft.altitudeUnit} onChange={e=>edit('altitudeUnit',e.target.value)}>
          <option value="ft">ft</option><option value="FL">FL</option>
        </select>}
      </div>
      {errors[key]&&<small id={'clearance-error-'+key} className="connection-feedback error">{errors[key]}</small>}
    </div>)}</div>
    <label className="field">Notes
      <textarea rows={2} maxLength={2000} placeholder={plan.notes} value={draft.notes} onChange={e=>edit('notes',e.target.value)}/>
    </label>
    <div className="row">
      {notice && draft!==active && <button type="button" className="btn btn-primary" onClick={()=>update(draft)}>Retry save</button>}
      {draft!==active ? <button type="button" className="btn btn-secondary" onClick={()=>update(active)}>Undo edits</button>
        : <button type="button" className="btn btn-secondary" onClick={()=>setReset(true)}><RotateCcw size={14}/>Clear</button>}
    </div>
    {reset&&<div className="clearance-reset"><span>Clear only this stage?</span>
      <button type="button" className="btn btn-secondary" onClick={()=>update({...emptyClearance})}>Confirm clear</button>
      <button type="button" className="btn btn-secondary" onClick={()=>setReset(false)}>Keep</button></div>}
    <p role="status">{notice || (draft!==active ? 'Draft saved · check highlighted fields' : active.savedAt ?
      'Auto-saved '+new Date(active.savedAt).toLocaleTimeString('en-GB',{timeZone:'UTC'})+' UTC' : 'Edits save automatically on this device.')}</p>
    {!!rows.length && <section aria-label="Clearance comparison">
      <h3>{demo?'Demo readings':'Simulator'} · saved targets</h3>
      {rows.map(row=><div className="clearance-comparison" key={row.label}><strong>{row.label}</strong>
        <span className={row.matching===true?'matching':''}>{row.value}{row.matching===true?' · matching':''}</span></div>)}
    </section>}
    <small>{syncStatus && syncStatus+' · '}Flight notes. No ATC messages or simulator commands are sent.</small>
  </form>;
}
