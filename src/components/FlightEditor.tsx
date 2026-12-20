import {useEffect,useRef,useState,type FormEvent} from "react";
import type {BookingApi,DispatchDraft,DispatchEdits} from "../services/acarsApi";
import "../styles/flightEditor.css";

type Props={api:BookingApi;flight:string;tail:number;close:()=>void;ready:(ticket:string)=>void};
export function FlightEditor({api,flight,tail,close,ready}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const [data,setData]=useState<{ticket:string;draft:DispatchDraft}>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    let live=true;
    setData(undefined);
    setError("");
    const timer=setTimeout(()=>{
      api.planDraft(flight,tail).then(result=>{
        if(!live)return;
        if(!result.draft || !/^[a-f0-9]{64}$/.test(result.ticket))throw Error();
        setData(result);
      }).catch(()=>{if(live)setError("Cannot load this booking. Refresh dispatch or use the full airline planner.")});
    },0);
    return ()=>{live=false;clearTimeout(timer);node.close()};
  },[api,flight,tail]);
  const d=data?.draft;
  const cargo=Math.round(Number(d?.cargo||0)*1000);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    e.stopPropagation();
    if(!data||!d||busy)return;
    const values=new FormData(e.currentTarget);
    const field=(key:string)=>String(values.get(key)??"").trim().toUpperCase();
    const edits:DispatchEdits={
      altn:field("altn")||"AUTO",route:field("route"),fl:Number(field("fl"))||null,
      origrwy:field("origrwy")||null,destrwy:field("destrwy")||null,addedfuel:Number(field("addedfuel"))||null
    };
    const passengers=Number(field("pax")),weight=Number(field("cargo"));
    if(d.editable&&(passengers!==Number(d.pax)||weight!==cargo))edits.load={passengers,cargo:weight};
    setBusy(true);
    setError("");
    try{
      const result=await api.planApply(data.ticket,edits);
      if(!result.prepared)throw Error();
      if(dialog.current?.open)ready(data.ticket);
    }catch(err){
      const code=(err as {status?:number}).status;
      if(code===400 && (err as Error).message.includes("origrwy"))setError("Check the departure runway.");
      else if(code===400 && (err as Error).message.includes("destrwy"))setError("Check the arrival runway.");
      else setError(code===400||code===422||code===409||code===410?(err as Error).message:"Unable to prepare plan. Close the editor and try again.");
      setBusy(false);
    }
  }
  return <dialog ref={dialog} className="flight-editor" aria-label="Flight planning" onCancel={e=>{e.preventDefault();if(!busy)close()}}>
    <header><div><small>SIMBRIEF</small><h2>{d?d.orig+" → "+d.dest:"Flight planning"}</h2></div>
      <button type="button" disabled={busy} onClick={close}>Cancel</button></header>
    {!d&&!error&&<p role="status">Loading aircraft and airline dispatch…</p>}
    {d&&<form onSubmit={submit}>
      <p>{d.reg} · Departure {d.deph}:{d.depm} UTC</p>
      <fieldset disabled={busy}>
        {(["orig","dest"] as const).map(end=><label key={end}>{d[end]} runway
          <input name={end+"rwy"} list={end+"-rwy"} placeholder="Auto" maxLength={3} pattern="(0[1-9]|[12][0-9]|3[0-6])[LRClrc]?" title="Runway 01 to 36 with optional L, R or C"/>
          <datalist id={end+"-rwy"}>{Array.isArray(d.runways?.[end])&&d.runways[end]!.map(r=><option key={r} value={r}/>)}</datalist>
        </label>)}
        <label>Alternate ICAO<input name="altn" maxLength={4} pattern="[a-zA-Z0-9]{4}" placeholder="Auto" defaultValue={d.altn==="AUTO"?"":d.altn}/></label>
        <label>Cruise level · FL<input name="fl" type="number" min={10} max={600} placeholder="Auto" defaultValue={d.fl||""}/></label>
        <label>Extra fuel · min<input name="addedfuel" type="number" min={0} max={999} placeholder="0"/></label>
        <label>Passengers<input type="number" name="pax" min={0} max={d.capacity} required readOnly={!d.editable||!d.capacity} defaultValue={d.pax}/></label>
        <label>Cargo · {d.units==="KGS"?"kg":"lb"}<input name="cargo" type="number" min={0} max={d.hold||undefined} required readOnly={!d.editable||!d.hold} defaultValue={cargo}/></label>
        <label className="route-input">ATC route<textarea name="route" rows={2} maxLength={1500} placeholder="Automatic routing" defaultValue={d.route}/></label>
      </fieldset>
      <footer><small>{d.editable?"Hold capacity includes baggage.":"Load set by airline dispatch."}</small>
        <button type="submit" disabled={busy}>{busy?"Checking plan…":"Continue to SimBrief ↗"}</button></footer>
    </form>}
    {error&&<p role="alert">{error}</p>}
  </dialog>
}
