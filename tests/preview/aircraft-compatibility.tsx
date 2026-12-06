import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AircraftCompatibilityPanel} from '../../src/components/AircraftCompatibilityPanel';
import {normalizeAircraftSnapshot} from '../../src/engine/aircraftProfiles';
import profile from '../../src/data/aircraft-profiles/fenix-a320.json';
import '../../src/styles/tokens.css';
const names=new Set<string>();function find(v:any){if(!v||typeof v!=='object')return;if(v.kind==='lvar')names.add(v.address);Object.values(v).forEach(find);}find(profile.features);names.add("S_FC_CAPT_EFIS_BARO_STD");names.add("S_PED_SPOILER_ARM");
function Preview(){
 const [scenario,setScenario]=useState('partial'),[compact,setCompact]=useState(false),[dark,setDark]=useState(false);
 document.documentElement.dataset.theme=dark?'dark':'light';
 const live=scenario!=='offline';
 const snapshot=normalizeAircraftSnapshot({connected:live,simulator:'msfs2024 (fixture)',aircraft_title:'Fenix A320 · development fixture',lat:40,lon:0,altitude_msl_ft:1200,altitude_agl_ft:200,ias_kt:0,gs_kt:0,fuel_kg:4200,vs_fpm:0,heading_true:0,pitch_deg:0,bank_deg:0,g_force:1,on_ground:true,parking_brake:true,engines_running:false,landing_lights_on:false,sim_rate:1,is_paused:false,
 lvars:scenario==='full'?Object.fromEntries([...names].map(n=>[n,0])):{FSDT_GSX_BOARDING_STATE:1},lvar_status:'ready',lvar_diagnostics:{source:scenario==='full'?'opensim_read_only':'mobiflight',companion_status:scenario==='full'?'ready':'waiting_for_module',mobiflight_status:'ready',configured_count:107}} as any);
 return <main style={{padding:24,height:'100vh',overflow:'auto',width:'100%'}}><h1>Development fixture</h1><p>No simulator or airline API connection. Values below are synthetic.</p><div style={{display:'flex',gap:12,marginBottom:24,flexWrap:'wrap'}}><label>Scenario <select aria-label="Scenario" value={scenario} onChange={e=>setScenario(e.target.value)}><option value="partial">Missing Fenix switches</option><option value="full">Received switches</option><option value="offline">Disconnected</option><option value="demo">Demo</option></select></label><button onClick={()=>setDark(!dark)}>{dark?'Light theme':'Dark theme'}</button><button onClick={()=>setCompact(!compact)}>{compact?'EFB width':'Compact width'}</button></div><div style={{maxWidth:compact?512:1120}}><AircraftCompatibilityPanel snapshot={snapshot} demo={scenario==='demo'} appVersion="development-fixture"/></div></main>;
}
createRoot(document.getElementById('root')!).render(<Preview/>);
