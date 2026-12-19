import type {FlightPhase,SimSnapshot} from "../types/acars";
export interface ChecklistCondition {metric:string;op:"eq";value:boolean|number}
export interface ChecklistItem {id:string;label:string;expected:string;condition?:ChecklistCondition}
export interface ChecklistGroup {id:string;label:string;phases:FlightPhase[];items:ChecklistItem[]}
export interface ChecklistTemplate {schemaVersion:1;id:string;groups:ChecklistGroup[]}
export interface AircraftChecklist {schemaVersion:1;id:string;icao:string;name:string;template:string;titleAliases:string[];overrides:Record<string,ChecklistItem>}
export interface ResolvedChecklist extends AircraftChecklist {groups:ChecklistGroup[]}
const phases=new Set(['boarding','pushback','taxi_out','takeoff','climb','cruise','descent','approach','go_around','landing','taxi_in','shutdown']);
const metrics=new Set(['battery_on','external_power_on','apu_on','parking_brake','nav_lights_on','beacon_lights_on','strobe_lights_on','taxi_lights_on','landing_lights_on','seatbelts_on','gear_down','spoilers_armed','baro_std']);
const id=(s:unknown):s is string=>typeof s==='string'&&/^[a-z0-9_]+$/.test(s);
function itemValid(v:ChecklistItem):boolean{return !!v&&id(v.id)&&typeof v.label==='string'&&!!v.label.trim()&&typeof v.expected==='string'&&!!v.expected.trim()&&(!v.condition||(metrics.has(v.condition.metric)&&v.condition.op==='eq'&&typeof v.condition.value==='boolean'));}
export function resolveChecklist(aircraft:AircraftChecklist,templates:ChecklistTemplate[]):ResolvedChecklist {
 const t=templates.find(t=>t.id===aircraft.template);if(!t||t.schemaVersion!==1||aircraft.schemaVersion!==1||!id(aircraft.id)||!/^[A-Z0-9]{2,4}$/.test(aircraft.icao)||!aircraft.name||!Array.isArray(aircraft.titleAliases)||aircraft.titleAliases.some(a=>typeof a!=='string'||!a.trim())||!Array.isArray(t.groups)||!t.groups.length)throw new Error('Invalid checklist definition.');
 const groupIds=new Set<string>(),keys=new Set<string>();
 const groups=t.groups.map(group=>{
  if(!id(group.id)||groupIds.has(group.id)||!group.label||!group.phases.length||group.phases.some(p=>!phases.has(p))||!group.items.length||group.items.length>100)throw new Error('Invalid checklist group.');
  groupIds.add(group.id);const itemIds=new Set<string>();
  return {...group,items:group.items.map(original=>{
   const key=group.id+'.'+original.id;keys.add(key);const item=aircraft.overrides[key]??original;
   if(!itemValid(item)||item.id!==original.id||itemIds.has(item.id))throw new Error('Invalid checklist item.');itemIds.add(item.id);return {...item};
  })};
 });
 if(Object.keys(aircraft.overrides).some(key=>!keys.has(key)))throw new Error('Checklist override has no matching item.');
 return {...aircraft,groups};
}
function aliasMatches(title:string,alias:string):boolean {
 const normalized=title.toLowerCase(),needle=alias.toLowerCase();let index=normalized.indexOf(needle);
 while(index>=0){const before=normalized[index-1],after=normalized[index+needle.length];if((!before||!/[a-z0-9]/.test(before))&&(!after||!/[a-z0-9]/.test(after)))return true;index=normalized.indexOf(needle,index+1);}return false;
}
export function chooseChecklist(catalog:ResolvedChecklist[],title:string,dispatchIcao:string,connected:boolean):{checklist:ResolvedChecklist;source:string} {
 const generic=catalog.find(c=>c.id==='generic');if(!generic)throw new Error('Generic checklist is required.');
 if(connected&&title){const matches=catalog.filter(c=>c.id!=='generic'&&c.titleAliases.some(alias=>aliasMatches(title,alias)));
  if(matches.length===1)return {checklist:matches[0],source:'Detected aircraft'};
  if(matches.length>1)return {checklist:generic,source:'Aircraft title is ambiguous — choose a type'};
 }
 const scheduled=catalog.find(c=>c.icao===dispatchIcao.toUpperCase());
 return scheduled?{checklist:scheduled,source:connected?'Dispatch type — verify aircraft':'Dispatch aircraft'}:{checklist:generic,source:'Generic flow — choose your aircraft'};
}
/** Unknown/unsupported telemetry cannot satisfy either ON or OFF. */
export function checklistReading(item:ChecklistItem,sim:SimSnapshot,isDemo=false):boolean|null {
 if(!item.condition||(!sim.connected&&!isDemo))return null;
 const {metric,value}=item.condition;if(sim.metric_availability?.[metric]===false)return null;
 const actual=(sim as unknown as Record<string,unknown>)[metric];if(typeof actual!==typeof value)return null;
 return actual===value;
}
export function checklistStatus(reading:boolean|null,manual?:boolean){
 const conflict=manual===true && reading===false;
 return {conflict,done:!conflict && (manual ?? reading===true)};
}
export function checklistScope(flightId:string|undefined,bidId:number|undefined,registration:string|undefined,type:string,title:string,simulator:string):string{return JSON.stringify([flightId??'no-flight',bidId??null,registration??'',type,title,simulator]);}
