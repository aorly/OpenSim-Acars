export interface CockpitObservation {
  result: "match" | "mismatch";
  value: number | boolean;
  source: string;
  observedAt: string;
}
export interface AircraftValidationRecord {
  schema: 1;
  scope: string;
  savedAt: string;
  observations: Record<string, CockpitObservation>;
}
export function aircraftValidationScope(version:string, simulator:string, profile:string, title:string) {
  return JSON.stringify([version,simulator.toLowerCase(),profile,title.trim().toLowerCase()]);
}
export function readAircraftValidation(raw:string|null,scope:string):AircraftValidationRecord|null {
  if(!raw||raw.length>50000)return null;
  try {
    const record=JSON.parse(raw);
    if(record?.schema!==1||record.scope!==scope||typeof record.savedAt!=="string"||!Number.isFinite(Date.parse(record.savedAt)))return null;
    if(!record.observations||typeof record.observations!=="object"||Array.isArray(record.observations)||Object.keys(record.observations).length>64)return null;
    for(const [id,value] of Object.entries(record.observations)) {
      const v=value as CockpitObservation;
      if(!/^[A-Za-z0-9_:.-]{1,80}$/.test(id)||!v||!["match","mismatch"].includes(v.result)||
        !(typeof v.value==="boolean"||typeof v.value==="number"&&Number.isFinite(v.value))||
        typeof v.source!=="string"||v.source.length>80||typeof v.observedAt!=="string"||!Number.isFinite(Date.parse(v.observedAt)))return null;
    }
    return record;
  } catch {return null;}
}
