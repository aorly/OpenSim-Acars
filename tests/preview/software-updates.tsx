import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SoftwareUpdateBanner,SoftwareUpdatePreferences} from '../../src/components/SoftwareUpdates';
import {initialUpdateStatus,type SoftwareUpdateStatus} from '../../src/services/softwareUpdates';
import '../../src/styles/tokens.css';
function Preview(){
 const [phase,setPhase]=useState<SoftwareUpdateStatus['phase']>('ready'),[blocked,setBlocked]=useState(false),[dark,setDark]=useState(false),[desktop,setDesktop]=useState(true),[action,setAction]=useState('');
 document.documentElement.dataset.theme=dark?'dark':'light';
 const [beta,setBeta]=useState(false);
 const updater={saving:false,channelError:"",setBeta:async(value:boolean)=>{setBeta(value);setPhase("current");},status:{...initialUpdateStatus,beta,phase,version:'0.0.0-fixture',downloaded:45,total:100,error:'Update service unavailable. Check your connection and try again.'},desktop,check:async()=>{setAction('Mock retry only');setPhase('current');},install:async()=>{setAction('Mock restart only — no installer');setPhase('installing');}};
 return <main style={{padding:24,height:'100vh',overflow:'auto'}}><h1>Updater fixture</h1><p>Synthetic states. No network, simulator or installer connection.</p><div style={{display:'flex',gap:12,marginBottom:24,flexWrap:'wrap'}}><label>State <select aria-label="State" value={phase} onChange={e=>setPhase(e.target.value as SoftwareUpdateStatus['phase'])}>{['downloading','ready','installing','error','current'].map(p=><option key={p}>{p}</option>)}</select></label><button onClick={()=>setDark(!dark)}>Theme</button><button onClick={()=>setBlocked(!blocked)}>Flight {blocked?'blocked':'clear'}</button><button onClick={()=>setDesktop(!desktop)}>{desktop?'Desktop':'Browser'}</button></div><SoftwareUpdateBanner updater={updater} blocked={blocked}/><SoftwareUpdatePreferences updater={updater} version="0.2.7"/><p role="status">{action}</p></main>;
}createRoot(document.getElementById('root')!).render(<Preview/>);
