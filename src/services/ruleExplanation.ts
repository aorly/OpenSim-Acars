import type {RuleEvent} from "../types/acars";
const operators={lt:"<",lte:"≤",gt:">",gte:"≥",eq:"=",neq:"≠"};
const labels:Record<string,string>={gs_kt:"Groundspeed",ias_kt:"Indicated airspeed",on_ground:"Ground state",landing_lights_on:"Landing lights",gear_down:"Gear handle",altitude_msl_ft:"Altitude MSL",altitude_agl_ft:"Altitude AGL",vs_fpm:"Vertical speed",abs_bank_deg:"Absolute bank",bank_deg:"Bank angle",pitch_deg:"Pitch angle",sim_rate:"Simulation rate",seatbelts_on:"Seatbelt sign",parking_brake:"Parking brake"};
const label=(metric:string)=>labels[metric]??metric.replaceAll("_"," ");
const units:Record<string,string>={ias_kt:"kt",gs_kt:"kt",altitude_msl_ft:"ft MSL",altitude_agl_ft:"ft AGL",vs_fpm:"ft/min",touchdown_vs_fpm:"ft/min",bank_deg:"°",abs_bank_deg:"°",pitch_deg:"°",fuel_kg:"kg",fuel_delta_kg:"kg",unexpected_fuel_added_kg:"kg",g_force:"G",touchdown_g_force:"G",wind_speed_kt:"kt",flaps_pct:"%",spoilers_pct:"%"};
const value=(v:unknown,metric:string)=>typeof v==="boolean"?metric==='on_ground'?v?'On ground':'Airborne':v?"On / true":"Off / false":typeof v==="number"&&Number.isFinite(v)?`${Number(v.toFixed(2)).toLocaleString("en-GB")}${units[metric]?" "+units[metric]:""}`:typeof v==="string"?v:"Not recorded";
export function ruleExplanation(event:RuleEvent){
 const evidence=event.evidence;
 const clauses=evidence?.condition.all?.length?evidence.condition.all:evidence?.condition.any??[];
 return {
  impact:event.points<0?`${Math.abs(event.points)} point deduction`:event.points>0?`+${event.points} points`:"No score change",
  condition:evidence?(evidence.condition.all?.length?"All conditions required":"Any condition sufficient"):"Original thresholds were not recorded for this event.",
  duration:evidence?`Observed match ${Number(evidence.observed_duration_sec.toFixed(1))} s · required ${evidence.required_duration_sec} s`:"Match duration not recorded",
  version:evidence?`Rule set ${evidence.manifest_version}`:"Historical event · saved context only",
  rows:clauses.length?clauses.map(c=>({metric:label(c.metric),actual:value(evidence?.metrics[c.metric]?.value,c.metric),expected:`${operators[c.op]} ${value(c.value,c.metric)}`,source:evidence?.metrics[c.metric]?.source??"Not recorded"})):Object.entries(event.context??{}).map(([metric,v])=>({metric:label(metric),actual:value(v,metric),expected:"Not recorded",source:"Saved event context"})),
 };
}
