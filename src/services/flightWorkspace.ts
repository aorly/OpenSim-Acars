import type {ActiveDispatch,SimSnapshot,FlightPhase} from '../types/acars';
import type {ResolvedChecklist} from './checklists';
export type LocalStorage=Pick<Storage,'getItem'|'setItem'>;
export function accountScope(apiUrl:string,pilotId:string|number|undefined,demo=false){let origin='local';try{const u=new URL(apiUrl);origin=u.origin+u.pathname;}catch{}return JSON.stringify([origin,pilotId??'offline',demo?'demo':'pilot']);}
export function flightScope(account:string,dispatch:ActiveDispatch|null){return dispatch?JSON.stringify([account,dispatch.flight_id,dispatch.bid_id,dispatch.aircraft?.registration??'']):'';}
export function readRecord(storage:Pick<Storage,'getItem'>,key:string):unknown{if(!key)return null;const raw=storage.getItem(key);if(!raw)return null;if(raw.length>400000)throw new Error('Saved workspace is too large to restore.');return JSON.parse(raw);}
export function writeRecord(storage:LocalStorage,key:string,value:unknown){if(!key)throw new Error('Select a flight before saving.');const text=JSON.stringify(value);if(text.length>400000)throw new Error('Workspace exceeds the local size limit.');storage.setItem(key,text);}
export interface ChecklistSelection {type:string;phase:string|null}
export function checklistSelection(storage:LocalStorage,key:string):ChecklistSelection{const v=readRecord(storage,'opensim_checklist_selection_v1:'+key) as any;return v?.version===1&&typeof v.type==='string'&&v.type.length<80&&(!v.phase||typeof v.phase==='string')?{type:v.type,phase:v.phase??null}:{type:'auto',phase:null};}
export function checklistDefinition(c:ResolvedChecklist){return JSON.stringify(c.groups.map(g=>[g.id,g.items.map(i=>[i.id,i.label,i.expected,i.condition??null]) ]));}
export function checklistManual(storage:LocalStorage,key:string,scope:string,c:ResolvedChecklist):Record<string,boolean>{
 const value=readRecord(storage,'opensim_checklist_manual_v1:'+key+':'+scope) as any;if(value?.version!==1||value.definition!==checklistDefinition(c))return {};
 const allowed=new Set(c.groups.flatMap(g=>g.items.map(i=>g.id+'.'+i.id)));return Object.fromEntries(Object.entries(value.items??{}).filter(([id,v])=>allowed.has(id)&&typeof v==='boolean')) as Record<string,boolean>;
}
export const clearanceStages = {
  departure: 'Departure',
  taxiOut: 'Taxi out',
  enroute: 'En route',
  arrival: 'Arrival',
  missed: 'Go-around',
  taxiIn: 'Taxi in',
} as const;
export type ClearanceStage = keyof typeof clearanceStages;
const stageForPhase: Record<FlightPhase, ClearanceStage> = {
  boarding: 'departure', pushback: 'taxiOut', taxi_out: 'taxiOut', takeoff: 'departure',
  climb: 'enroute', cruise: 'enroute', descent: 'arrival', approach: 'arrival',
  go_around: 'missed', landing: 'arrival', taxi_in: 'taxiIn', shutdown: 'taxiIn',
};
export function clearanceStage(phase: FlightPhase) { return stageForPhase[phase]; }
export function clearanceScope(scope: string, stage: ClearanceStage | 'legacy') {
  return stage === 'legacy' ? scope : scope + ':' + stage;
}
export interface Clearance {holdShort:string;taxiOrigin:string;taxiDetail:string;approach:string;direct:string;instruction:string;altitude:string;altitudeUnit:'ft'|'FL';heading:string;speed:string;squawk:string;frequency:string;runway:string;notes:string;savedAt:string}
export const emptyClearance:Clearance={holdShort:'',taxiOrigin:'',taxiDetail:'',approach:'',direct:'',instruction:'',altitude:'',altitudeUnit:'ft',heading:'',speed:'',squawk:'',frequency:'',runway:'',notes:'',savedAt:''};
export function validateClearance(value:Clearance):Record<string,string>{
 const e:Record<string,string>={},numeric=(key:'altitude'|'heading'|'speed'|'frequency',min:number,max:number,decimals=false)=>{const s=value[key].trim();if(s&&(!(decimals?/^\d{3}(?:\.\d{1,3})?$/.test(s):/^\d+$/.test(s))||!Number.isFinite(Number(s))||Number(s)<min||Number(s)>max))e[key]=`Use ${min}–${max}${decimals?' MHz':''}.`;};
 numeric('altitude',0,value.altitudeUnit==='FL'?600:60000);numeric('heading',0,360);numeric('speed',0,600);numeric('frequency',118,136.99,true);
 if(value.squawk&&!/^[0-7]{4}$/.test(value.squawk))e.squawk='Use four digits from 0 to 7.';
 if(value.runway&&!/^(0[1-9]|[12][0-9]|3[0-6])[LRC]?$/.test(value.runway.toUpperCase()))e.runway='Use a runway such as 03 or 27L.';
 if(value.notes.length>2000)e.notes='Keep notes under 2,000 characters.';return e;
}
function parseClearance(raw:Partial<Clearance>|undefined):Clearance {
 const value={...emptyClearance};
 for(const k of Object.keys(value) as (keyof Clearance)[]){
   if(k!=='altitudeUnit' && typeof raw?.[k]==='string')value[k]=raw[k];
 }
 value.altitudeUnit=raw?.altitudeUnit==='FL'?'FL':'ft';
 return value;
}
export function clearanceState(storage:LocalStorage,key:string){
 const raw=readRecord(storage,'opensim_clearance_v1:'+key) as {version:number;value?:Clearance;draft?:Clearance}|null;
 const saved=parseClearance(raw?.version===1?raw.value:undefined);
 const value=Object.keys(validateClearance(saved)).length?{...emptyClearance}:saved;
 return {value,draft:raw?.version===1 && raw.draft ? parseClearance(raw.draft) : value};
}
export function savedClearance(storage:LocalStorage,key:string){return clearanceState(storage,key).value;}
export function autoSaveClearance(storage:LocalStorage,key:string,active:Clearance,edited:Clearance){
 const incomplete=Object.keys(validateClearance(edited)).length>0;
 const value=incomplete?active:{...edited,runway:edited.runway.toUpperCase(),savedAt:new Date().toISOString()};
 writeRecord(storage,'opensim_clearance_v1:'+key,{version:1,value,draft:incomplete?edited:undefined});
 return {value,draft:incomplete?edited:value};
}
export function clearanceComparison(c:Clearance,sim:SimSnapshot){
 const available=(key:string,value:unknown)=>sim.connected&&sim.metric_availability?.[key]!==false&&typeof value==='number'&&Number.isFinite(value);
 const rows:{label:string;value:string;matching:boolean|null}[]=[];
 if(c.altitude){const known=available('altitude_indicated_ft',sim.altitude_indicated_ft)&&(c.altitudeUnit!=='FL'||(sim.baro_std===true&&sim.metric_availability?.baro_std!==false));const delta=known?sim.altitude_indicated_ft!-Number(c.altitude)*(c.altitudeUnit==='FL'?100:1):0;rows.push({label:'Altitude',value:known?`${delta>=0?'+':''}${Math.round(delta)} ft from cleared target`:(c.altitudeUnit==='FL'?'STD indicated altitude unavailable':'Indicated altitude unavailable'),matching:known?Math.abs(delta)<=200:null});}
 if(c.heading){const known=available('heading_magnetic',sim.heading_magnetic);const diff=known?Math.abs(((sim.heading_magnetic!-Number(c.heading)+540)%360)-180):0;rows.push({label:'Magnetic heading',value:known?`${diff.toFixed(0)}° from target`:'Magnetic heading unavailable',matching:known?diff<=5:null});}
 if(c.speed){const known=available('ias_kt',sim.ias_kt),diff=sim.ias_kt-Number(c.speed);rows.push({label:'Indicated airspeed',value:known?`${diff>=0?'+':''}${Math.round(diff)} kt from target`:'IAS unavailable',matching:known?Math.abs(diff)<=10:null});}
 if(c.squawk){const known=sim.connected&&sim.metric_availability?.squawk!==false&&typeof sim.squawk==='string'&&/^[0-7]{4}$/.test(sim.squawk);rows.push({label:'Squawk',value:known?`Simulator ${sim.squawk}`:'Squawk unavailable',matching:known?sim.squawk===c.squawk:null});}
 if(c.frequency){const known=available('com1_mhz',sim.com1_mhz);rows.push({label:'COM1',value:known?`${sim.com1_mhz!.toFixed(3)} MHz`:'COM1 unavailable',matching:known?Math.abs(sim.com1_mhz!-Number(c.frequency))<.005:null});}
 return rows;
}

export function runwayId(raw?:string|null) {
 const id=(raw??'').trim().toUpperCase().replace(/^RW(?:Y)?\s*/,'').replace(/^(\d)([LRC]?)$/,'0$1$2');
 return /^(0[1-9]|[12][0-9]|3[0-6])[LRC]?$/.test(id)?id:'';
}
export function planSuggestions(page:ClearanceStage|'legacy',plan:ActiveDispatch['simbrief'],draft:Clearance) {
 const result:Partial<Clearance>={};
 const dep=page==='departure'||page==='taxiOut';
 const rwy=runwayId(dep?plan.departure_rwy:plan.arrival_rwy);
 if((dep||page==='arrival') && !draft.runway && rwy) result.runway=rwy;
 const procedure=page==='departure'?plan.sid:page==='arrival'?plan.star:null;
 if(procedure && !draft.instruction && (!draft.runway || runwayId(draft.runway)===rwy)) result.instruction=procedure;
 const fl=plan.cruise_fl;
 if(page==='enroute' && !draft.altitude && fl && Number.isInteger(fl) && fl>0 && fl<=600) {
   result.altitude=String(fl); result.altitudeUnit='FL';
 }
 return result;
}
