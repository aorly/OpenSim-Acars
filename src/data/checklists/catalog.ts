import {resolveChecklist,type AircraftChecklist,type ChecklistTemplate} from "../../services/checklists";
const templates=Object.values(import.meta.glob('./templates/*.json',{eager:true,import:'default'})) as ChecklistTemplate[];
const aircraft=Object.values(import.meta.glob('./aircraft/*.json',{eager:true,import:'default'})) as AircraftChecklist[];
export const aircraftChecklists=aircraft.map(a=>resolveChecklist(a,templates)).sort((a,b)=>a.name.localeCompare(b.name));
