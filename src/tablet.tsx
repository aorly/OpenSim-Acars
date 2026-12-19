import {NightSwitch,useDisplayMode} from "./components/DisplayMode";
import {useClearanceSync} from './services/clearanceSync';
import {parseGroundLayout,type GroundLayout} from "./services/groundLayout";
import {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Moon, Sun, Plane, NotebookPen} from 'lucide-react';
import {TabletEfbView, type TabletEfbViewProps} from './components/TabletEfbView';
import {ApproachWorkspace} from './components/ApproachWorkspace';
import {AtcClearanceCard} from './components/AtcClearanceCard';
import {evaluatePreflightChecks} from './engine/preflightChecks';
import {flightScope} from './services/flightWorkspace';
import {fetchMetars, type MetarEntry} from './services/metarService';
import './styles/tokens.css';
import './styles/workspace.css';
import './styles/tablet.css';

type Snapshot = Pick<TabletEfbViewProps, 'view'|'phase'|'sim'|'dispatch'|'oooi'|'liveScore'|
  'detectedStand'|'ruleEvents'|'actionEvents'|'metars'|'atisReports'|'hoppieMessages'|'trackCoords'|
  'departureMetrics'|'landingMetrics'|'airacCycle'|'isDemo'> & { clearanceEditing?:boolean; clearanceToken?:string; sampledAt:number; pilotId?:number };
const noop=()=>{};
const unavailable=async()=>{throw new Error('Use desktop ACARS for this action.');};

const invite=new URLSearchParams(location.hash.slice(1)).get('pair');
if(location.hash)history.replaceState(null,'',location.pathname);
let pairing=invite?fetch('/api/pair',{method:'POST',headers:{'X-Pair-Code':invite},credentials:'same-origin'}).then(r=>r.ok,()=>false):Promise.resolve(true);
function Tablet() {
  const [unpaired,setUnpaired]=useState(false);
  const [state,setState]=useState<Snapshot|null>(null);
  const [offline,setOffline]=useState(false);
  const [light,setLight]=useState(()=>localStorage.getItem('opensim-tablet-light')==='true');
  const display=useDisplayMode(light?'light':'dark');
  useEffect(()=>{
    localStorage.setItem('opensim-tablet-light',String(light));
  },[light]);
  useEffect(()=>{
    let stopped=false, timer:number, lastSample=0, changed=0;
    const poll=async()=>{
      const controller=new AbortController();
      const timeout=window.setTimeout(()=>controller.abort(),4500);
      try {
        await pairing;
        const res=await fetch('/api/state',{cache:'no-store',signal:controller.signal});
        if(res.status===403){if(!stopped){setState(null);setUnpaired(true);}return;}
        if(!res.ok) throw new Error();
        const data:Snapshot=await res.json();
        if(stopped)return;
        if(!data.sim || !data.sampledAt)throw new Error();
        if(data.sampledAt!==lastSample){
          lastSample=data.sampledAt;
          changed=Date.now();
          setState(data);
        }
        setOffline(Date.now()-changed>6000);
      } catch { if(!stopped)setOffline(true); }
      finally {
        clearTimeout(timeout);
        if(!stopped)timer=window.setTimeout(poll,document.hidden?3000:750);
      }
    };
    void poll();
    return ()=>{stopped=true;clearTimeout(timer);};
  },[]);
  if(!state)return <main className="lan-connect"><Plane size={32}/><h1>OpenSim ACARS</h1>
    <p>{unpaired?'Scan a fresh pairing invitation in desktop Settings.':offline?'Waiting for the desktop feed. Reconnecting…':'Connecting to desktop…'}</p></main>;
  const scope=flightScope(state.isDemo?'tablet-demo':'tablet-'+state.pilotId,state.dispatch);
  return <Workspace key={scope} scope={scope} state={state} offline={offline} display={display} light={display.theme==="light"} toggle={()=>{display.setNight(false);setLight(display.theme==="dark")}}/>;
}

function Workspace({state,scope,offline,light,toggle,display}:{display:ReturnType<typeof useDisplayMode>;state:Snapshot;scope:string;offline:boolean;light:boolean;toggle:()=>void}){
  useClearanceSync(scope,state.clearanceToken||'',false,!!state.clearanceEditing);
  const [approach,setApproach]=useState(false);
  const [notes,setNotes]=useState(false);
  const [ground,setGround]=useState<Record<string,GroundLayout|null>>({});
  const [retry,reload]=useState(0);
  useEffect(()=>{
    if(!state.dispatch||state.isDemo)return;
    const controller=new AbortController();
    const airports=[state.dispatch.departure.icao,state.dispatch.arrival.icao];
    let timer:number;
    async function read(attempt:number){
      try{
        const res=await fetch('/api/ground',{signal:controller.signal,cache:'no-store'});
        const data=await res.json();
        if(controller.signal.aborted)return;
        const next:Record<string,GroundLayout|null>={};
        for(const icao of airports){
          if(data[icao]) next[icao]=parseGroundLayout(data[icao],icao);
          else if(icao in data || attempt>=10) next[icao]=null;
        }
        setGround(next);
        if(airports.some(icao=>!(icao in next)))timer=window.setTimeout(()=>void read(attempt+1),2000);
      }catch{if(!controller.signal.aborted)setGround(Object.fromEntries(airports.map(id=>[id,null])));}
    }
    void read(0);
    return ()=>{controller.abort();clearTimeout(timer);};
  },[scope,retry]);
  const [reports,setReports]=useState<MetarEntry[]>([]);
  const [weatherError,setWeatherError]=useState(false);
  const d=state.dispatch;
  const sim=offline?{...state.sim,connected:false}:state.sim;
  const metars=[...new Set([...state.metars,...reports].map(m=>m.icao))].map(icao=>{
    const pc=state.metars.find(m=>m.icao===icao), local=reports.find(m=>m.icao===icao);
    return local && (!pc || local.fetchedAt>pc.fetchedAt) ? {...local,taf:local.taf||pc?.taf,tafSource:local.taf?local.tafSource:pc?.tafSource} : pc!;
  });
  async function refresh(){
    if(!d)return;
    try{
      const data=await fetchMetars([d.departure.icao,d.arrival.icao,d.alternate_icao||'']);
      const valid=data.filter(m=>m.source==='vatsim');
      if(valid.length)setReports(valid);
      setWeatherError(!valid.length);
    }catch{setWeatherError(true);}
  }
  return <div className="app-shell tablet-mode lan-efb">
    <header className="lan-bar">
      <Plane size={22}/><div><strong>{d ? d.callsign+' · '+d.departure.icao+' → '+d.arrival.icao : 'OpenSim ACARS'}</strong>
      <span>{state.isDemo?'Demo · ':''}{state.view==='active'?state.phase.replaceAll('_',' '):state.view==='finished'?'Finished':'Preflight'} · AIRAC {state.airacCycle||'—'}</span></div>
      <span role="status" className={offline?'lan-offline':''}>{offline?'Feed lost · last snapshot':sim.connected?'Simulator connected':'Desktop linked'}</span>
      {d && <button className="icon-btn" aria-label="ATC clearance" aria-pressed={notes} onClick={()=>setNotes(!notes)}><NotebookPen size={20}/></button>}
      <NightSwitch {...display}/>
      <button className="icon-btn" aria-label={light?'Dark theme':'Light theme'} onClick={toggle}>{light?<Moon/>:<Sun/>}</button>
    </header>
    {weatherError && <button className="lan-weather" onClick={()=>setWeatherError(false)}>Weather refresh unavailable · showing existing reports · Dismiss</button>}
    {d && <AtcClearanceCard key={scope} ground={ground} retryGround={()=>reload(n=>n+1)} open={notes} dispatch={d} scope={scope} phase={state.view==='idle'?'boarding':state.phase} sim={sim}
      demo={!!state.isDemo} adapter={null} onClose={()=>setNotes(false)}/>}
    <div className="app-content">
      {approach && d && <div className="lan-approach"><ApproachWorkspace dispatch={d} sim={sim} reports={metars} demo={!!state.isDemo} onClose={()=>setApproach(false)}/></div>}
      <TabletEfbView {...state} ground={ground} lan sim={sim} metars={metars} theme={light?'light':'dark'}
        workspaceKey={scope} preflight={d?evaluatePreflightChecks(d,sim,state.detectedStand,!!state.isDemo):null}
        interrupted={null} onOpenApproach={()=>setApproach(true)} onRefreshMetars={refresh}
        airacAirports={[]} pmtilesUrl={null} apiBaseUrl="" apiKey="" siteDispatchUrl=""
        busy={false} lastSimSample={null} siteContact={{success:null,failed:false}} ownPilotId={0} ownPirepId={null}
        replaySamples={0} approachSamples={0} onOpenReplay={noop} onRefreshDispatch={noop} onOpenSiteDispatch={noop}
        onResumeInterrupted={noop} onDiscardInterrupted={noop} onStartFlight={noop} onFinishFlight={noop} onCancelFlight={noop}
        onRequestDatis={unavailable}/>
    </div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Tablet/>);
