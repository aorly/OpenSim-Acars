import {ArrowRight,FileDiff} from "lucide-react";
import {briefingChanges} from "../services/briefingRevision";
import type {ActiveDispatch} from "../types/acars";
export function BriefingRevision({base,incoming,blocked,onAccept,onKeep}:{base:ActiveDispatch;incoming:ActiveDispatch;blocked:boolean;onAccept:()=>void;onKeep:()=>void}){
 const changes=briefingChanges(base,incoming);
 return <section className="briefing-revision" aria-label="SimBrief revision review"><header><h2><FileDiff size={20}/>Review revised briefing</h2><p>{base.departure.icao} → {base.arrival.icao} · {base.aircraft?.registration??"No aircraft"}. Your selected plan is unchanged.</p></header><div className="revision-table"><table><thead><tr><th>Changed item</th><th>Selected plan</th><th>Received revision</th></tr></thead><tbody>{changes.map(change=><tr key={change.label}><th scope="row">{change.label}</th><td>{change.before}</td><td>{change.after}</td></tr>)}</tbody></table></div>{blocked&&<p role="status">A recording is active, or the selected flight changed. This revision cannot replace its plan.</p>}<footer><button type="button" className="btn btn-secondary" onClick={onKeep}>Keep selected plan</button><button type="button" className="btn btn-primary" disabled={blocked} onClick={onAccept}>Accept revision <ArrowRight size={16}/></button></footer></section>;
}
