import {useEffect} from 'react';
import {clearanceStages, clearanceScope, clearanceState, autoSaveClearance, emptyClearance, type Clearance} from './flightWorkspace';

type Stage=keyof typeof clearanceStages|'legacy';
type Stamp=[number,string,string];
type Fields=Record<string,Stamp>;
const stages:Stage[]=[...Object.keys(clearanceStages) as Stage[],'legacy'];
const keys=Object.keys(emptyClearance).filter(k=>k!=='savedAt') as (keyof Clearance)[];
const device=Math.random().toString(36).slice(2);
const ledger=(scope:string)=>'opensim_clearance_sync:'+scope;
function read(scope:string):Fields{return JSON.parse(localStorage.getItem(ledger(scope))||'{}');}
function newer(a:Stamp,b?:Stamp){return !b || a[0]>b[0] || (a[0]===b[0] && a[1]>b[1]);}

export function recordClearanceEdit(scope:string,stage:Stage,before:Clearance,after:Clearance){
  const fields=read(scope);
  for(const k of keys)if(before[k]!==after[k]){
    const id=stage+'.'+k;
    fields[id]=[Math.max(Date.now(),(fields[id]?.[0]||0)+1),device,after[k]];
  }
  localStorage.setItem(ledger(scope),JSON.stringify(fields));
  window.dispatchEvent(new CustomEvent('clearance-sync-status',{detail:'Saved on this device'}));
}
export function useClearanceSync(scope:string,token:string,desktop:boolean,canEdit=true){
  useEffect(()=>{
    if(!scope || !token)return;
    let stopped=false,timer:number;
    function status(message:string){window.dispatchEvent(new CustomEvent('clearance-sync-status',{detail:message}));}
    async function exchange(){
      try{
        const sent=read(scope);
        // Bring previously saved local notes into the shared flight once.
        for(const stage of stages){
          const {draft,value}=clearanceState(localStorage,clearanceScope(scope,stage));
          for(const k of keys){
            const id=stage+'.'+k;
            if(!sent[id] && draft[k]!==emptyClearance[k])sent[id]=[Date.parse(value.savedAt)||1,device,draft[k]];
          }
        }
        let remote:Fields;
        if(desktop){
          const {invoke}=await import('@tauri-apps/api/core');
          if(stopped)return;
          remote=await invoke<Fields>('tablet_clearances',{token,fields:sent});
        }else{
          const res=await fetch('/api/clearance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,fields:canEdit?sent:{}}),signal:AbortSignal.timeout(6000)});
          if(!res.ok)throw Error();
          remote=await res.json();
        }
        if(stopped)return;
        const current=read(scope);
        for(const stage of stages){
          const key=clearanceScope(scope,stage);
          const {value,draft}=clearanceState(localStorage,key);
          const updated={...draft};
          let changed=false;
          for(const field of keys){
            const id=stage+'.'+field,stamp=remote[id];
            if(stamp && newer(stamp,current[id])){
              current[id]=stamp;
              if(updated[field]!==stamp[2]){Object.assign(updated,{[field]:stamp[2]});changed=true;}
            }
          }
          if(changed){
            autoSaveClearance(localStorage,key,value,updated);
            window.dispatchEvent(new CustomEvent('clearance-received',{detail:key}));
            if(stage==='taxiOut'||stage==='taxiIn')window.dispatchEvent(new Event('opensim:taxi-change'));
          }
        }
        localStorage.setItem(ledger(scope),JSON.stringify(current));
        const pending=Object.entries(current).some(([id,stamp])=>newer(stamp,remote[id]));
        status(!canEdit?'Viewer · edits stay on this device':pending?'Changes waiting to sync':'Synced '+new Date().toISOString().slice(11,19)+' UTC');
      }catch{if(!stopped)status('Offline · edits saved on this device');}
      if(!stopped)timer=window.setTimeout(exchange,1800);
    }
    void exchange();return ()=>{stopped=true;clearTimeout(timer);};
  },[scope,token,desktop,canEdit]);
}
