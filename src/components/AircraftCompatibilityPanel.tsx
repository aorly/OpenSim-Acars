import {useEffect,useState} from "react";
import {AlertCircle,CheckCircle2,ClipboardCheck,Plane,Radio} from "lucide-react";
import type {SimSnapshot} from "../types/acars";
import {describeAircraftCompatibility} from "../engine/aircraftProfiles";
import {aircraftValidationScope,readAircraftValidation,type AircraftValidationRecord,type CockpitObservation} from "../engine/aircraftValidation";

export function AircraftCompatibilityPanel({snapshot,demo,appVersion}:{snapshot:SimSnapshot;demo:boolean;appVersion:string}) {
  const model=describeAircraftCompatibility(snapshot,demo);
  const scope=aircraftValidationScope(appVersion,snapshot.simulator,model.profile.meta.id,snapshot.aircraft_title??"");
  const storageKey="opensim_aircraft_validation_v1:"+scope;
  const [saved,setSaved]=useState<AircraftValidationRecord|null>(null);
  const [observations,setObservations]=useState<Record<string,CockpitObservation>>({});
  const [observationScope,setObservationScope]=useState(scope);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>{
    try {setSaved(readAircraftValidation(localStorage.getItem(storageKey),scope));}catch{setSaved(null);}
    setObservations({});setObservationScope(scope);setMessage("");setError("");
  },[storageKey,scope]);
  const current=saved?.scope===scope?saved:null;
  const mismatch=current&&Object.values(current.observations).some(v=>v.result==="mismatch");
  const pending=(observationScope===scope?Object.keys(observations):[]).filter(id=>model.rows.some(r=>r.id===id&&r.available));
  const canSave=model.live&&Boolean(snapshot.aircraft_title?.trim())&&pending.length>0;
  const source=model.live?({opensim_read_only:"Read-only companion",mobiflight:"MobiFlight fallback",none:"No switch connection"}[model.diagnostics?.source??"none"]):"Not connected";
  const companion=model.demo?"Demo":!model.live?"Simulator offline":!model.diagnostics?"Not reported by this build":model.diagnostics.companion_status==="ready"?"Receiving":model.diagnostics.companion_status==="stale"?"Stopped receiving":"Not detected";
  function save() {
    if(!canSave)return;
    const record:AircraftValidationRecord={schema:1,scope,savedAt:new Date().toISOString(),observations:{...current?.observations,...Object.fromEntries(pending.map(id=>[id,observations[id]]))}};
    try {localStorage.setItem(storageKey,JSON.stringify(record));setSaved(record);setObservations({});setError("");setMessage("Cockpit checks saved on this device.");}
    catch {setMessage("");setError("Could not save on this device. Your flight is unaffected; try again when local storage is available.");}
  }
  return <section className="aircraft-compatibility" aria-labelledby="aircraft-compatibility-title">
    <header className="compatibility-heading"><div><h2 id="aircraft-compatibility-title"><Plane size={18} aria-hidden="true"/> Aircraft connection</h2><p>{snapshot.aircraft_title?.trim()||"Load an aircraft in your simulator."}</p></div><span className={model.live?"compatibility-state live":"compatibility-state"}>{model.demo?"Demo data":model.live?"Live data":"Disconnected"}</span></header>
    <dl className="compatibility-facts">
      <div><dt>Selected profile</dt><dd>{model.profile.meta.name}<small>{model.generic?"Generic tracking profile":"Configured · flight test pending"}</small></dd></div>
      <div><dt>Switch connection</dt><dd><Radio size={14} aria-hidden="true"/>{model.live&&!model.diagnostics?"Source not reported":source}<small>Companion: {companion}</small></dd></div>
      <div><dt>Readings available</dt><dd className="tabular">{model.available} / {model.rows.length}<small>{model.expectedLvars?`${model.receivedLvars} / ${model.expectedLvars} profile variables · `:""}{model.gsxLvars} GSX variables</small></dd></div>
    </dl>
    {model.signals.length>0&&<details className="compatibility-details"><summary>Aircraft variables · {model.receivedLvars} of {model.expectedLvars} received</summary>
      <p>Raw simulator values for this profile. A switch position of zero is a reading. Missing inputs stay unknown.</p>
      <div className="ops-signals">{model.signals.map(s=><div key={s.name}><code>{s.name}</code><b>{s.value==null?"Unavailable":Number(s.value.toFixed(3))}</b></div>)}</div>
    </details>}
    {model.live&&model.expectedLvars>model.receivedLvars&&<p className="compatibility-note"><AlertCircle size={16} aria-hidden="true"/>Some aircraft switches are missing. Check the companion is installed and restart MSFS after installation. Missing readings stay unavailable.</p>}
    {snapshot.simulator.toLowerCase().includes("xplane")&&<p className="compatibility-note">X-Plane uses basic UDP telemetry. Aircraft-specific switch datarefs are not connected in this build.</p>}
    <details className="compatibility-details"><summary>Review readings &amp; cockpit checks</summary>
      <p className="muted">Compare the displayed readings with your cockpit. These are local observations for this aircraft and app version, not a completed flight test. Do not change controls during a flight just to test them.</p>
      <div className="compatibility-table-wrap"><table className="compatibility-table"><thead><tr><th scope="col">Reading</th><th scope="col">Live value</th><th scope="col">Cockpit check</th></tr></thead><tbody>
        {model.rows.map(row=><tr key={row.id}><th scope="row">{row.label}<small>{row.available?row.source:row.reason}</small></th><td className={row.available?"tabular":"muted"}>{!row.available?"Unavailable":typeof row.value==="boolean"?row.value?"On":"Off":`${Number(row.value).toLocaleString(undefined,{maximumFractionDigits:1})} ${row.unit}`}</td><td><select aria-label={`${row.label}: compare with cockpit`} disabled={!row.available||!snapshot.aircraft_title?.trim()} value={observations[row.id]?.result??""} onChange={event=>{
          const result=event.target.value as CockpitObservation["result"]|"";
          setObservationScope(scope);setObservations(old=>{const next=observationScope===scope?{...old}:{};if(!result)delete next[row.id];else if(row.available&&row.value!==null)next[row.id]={result,value:row.value,source:row.source,observedAt:new Date().toISOString()};return next;});setMessage("");
        }}><option value="">Not checked</option><option value="match">Matches cockpit</option><option value="mismatch">Does not match</option></select>{current?.observations[row.id]&&<small>Saved: {current.observations[row.id].result==="match"?"matched":"mismatch"}</small>}</td></tr>)}
      </tbody></table></div>
      <div className="compatibility-save"><button type="button" className="btn btn-secondary" disabled={!canSave} onClick={save}><ClipboardCheck size={16} aria-hidden="true"/>Save local checks</button><span className="muted">{pending.length} new {pending.length===1?"observation":"observations"}</span></div>
      {message&&<p className="compatibility-feedback" role="status">{message}</p>}{error&&<p className="compatibility-feedback error" role="alert">{error}</p>}
    </details>
    <div className="compatibility-history" data-status={mismatch?"mismatch":"neutral"}>{current?<>{mismatch?<AlertCircle size={16} aria-hidden="true"/>:<CheckCircle2 size={16} aria-hidden="true"/>}<span>{mismatch?"Local check includes a mismatch":"Local cockpit observations saved"}<small>{Object.keys(current.observations).length} {Object.keys(current.observations).length===1?"reading":"readings"} · {new Date(current.savedAt).toLocaleString()} · app {appVersion}</small></span></>:<><ClipboardCheck size={16} aria-hidden="true"/><span>No local cockpit check saved<small>Full-flight validation remains pending.</small></span></>}</div>
  </section>;
}
