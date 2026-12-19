import {useMemo,useState} from 'react';
import type {ResolvedChecklist} from '../services/checklists';
import {checklistDefinition,checklistManual,checklistSelection,writeRecord,type ChecklistSelection} from '../services/flightWorkspace';
function restore<T>(load:()=>T,fallback:T){try{return {value:load(),error:''};}catch{return {value:fallback,error:'Saved checklist could not be read. Existing storage has been retained.'};}}
export function useChecklistSelection(key:string){
 const restored=useMemo(()=>restore(()=>key?checklistSelection(localStorage,key):{type:'auto',phase:null},{type:'auto',phase:null}),[key]);
 const [memory,setMemory]=useState<{key:string;value:ChecklistSelection}|null>(null),[error,setError]=useState('');
 const value=memory?.key===key?memory.value:restored.value;
 const save=(patch:Partial<ChecklistSelection>)=>{const next={...value,...patch};setMemory({key,value:next});try{if(!key)throw new Error();writeRecord(localStorage,'opensim_checklist_selection_v1:'+key,{version:1,...next});setError('');}catch{setError('Checklist selection could not be saved on this PC.');}};
 return {value,save,error:error||restored.error};
}
export function useManualChecklist(key:string,scope:string,c:ResolvedChecklist){
 const definition=checklistDefinition(c),identity=key+'|'+scope+'|'+definition;
 const restored=useMemo(()=>restore(()=>key?checklistManual(localStorage,key,scope,c):{},{} as Record<string,boolean>),[identity]);
 const [memory,setMemory]=useState<{identity:string;value:Record<string,boolean>}|null>(null),[error,setError]=useState('');
 const value=memory?.identity===identity?memory.value:restored.value;
 const commit=(next:Record<string,boolean>)=>{setMemory({identity,value:next});try{if(!key)throw new Error();writeRecord(localStorage,'opensim_checklist_manual_v1:'+key+':'+scope,{version:1,definition,items:next,savedAt:new Date().toISOString()});setError('');}catch{setError('Manual checks remain in this view but could not be saved on this PC.');}};
 return {value,clear:(item:string)=>{const next={...value};delete next[item];commit(next)},set:(item:string,done:boolean)=>commit({...value,[item]:done}),reset:()=>commit({}),error:error||restored.error};
}
