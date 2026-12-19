import {useState,type ReactNode} from "react";
import type {ActiveDispatch} from "../types/acars";
import type {RadioLink} from "./useRadio";
import {decode,reply,validate,pdc,oceanic,type Draft} from "../services/datalink";
import "../styles/comms.css";

export function Comms({radio:r,flight:f,atis,company}:{radio:RadioLink;flight:ActiveDispatch;atis:ReactNode;company:string[]}){
 const [tab,open]=useState("Inbox"),[station,to]=useState(""),[body,write]=useState(""),[kind,select]=useState("Departure"),[draft,review]=useState<Draft|null>(null);
 const [fields,change]=useState<Record<string,string>>({});
 const input=(key:string,label:string,max:number)=><label>{label}<input maxLength={max} autoComplete="off" value={fields[key]??""} onChange={e=>change({...fields,[key]:e.target.value.toUpperCase()})}/></label>;
 const text=kind==="Departure"?pdc(f,fields.stand??"",fields.atis??""):kind==="Oceanic"?oceanic(r.caller,fields.fix??"",fields.time??"",fields.mach??"",fields.fl??""):body.trim();
 const candidate:Draft={station,body:text,type:"telex"};
 const problem=validate(candidate,r.caller);
 return <section className="radio-page">
  <header><div><h2>Communications</h2><span>{r.caller} · {f.departure.icao} → {f.arrival.icao}</span></div>
  <label>Receiver<select value={r.mode} disabled={r.busy||!!draft} onChange={e=>r.choose(e.target.value as typeof r.mode)}><option>Off</option><option>Cockpit</option><option disabled={!r.valid}>ACARS</option></select></label></header>
  {r.warning&&<p role="alert">{r.warning}</p>}
  {!r.enabled&&<p>{r.mode==="Cockpit"?"Cockpit owns the callsign. App polling and sending are off.":r.valid?"Select ACARS only if the cockpit is not receiving on this callsign.":"Use a live flight with a valid callsign and add your Hoppie logon in Settings."}</p>}
  <nav>{["Inbox","Request","Weather","Company"].map(t=><button type="button" key={t} aria-pressed={tab===t} disabled={!!draft} onClick={()=>open(t)}>{t}{t==="Inbox"&&r.unread.length?" · "+r.unread.length:""}</button>)}</nav>
  <div role="status">{r.busy?"Contacting Hoppie…":r.notice}</div>
  {draft&&<div className="radio-review" role="region" aria-label="Review outbound message" ref={el=>{if(el)el.scrollIntoView({block:"nearest"})}}><strong>Review · {r.caller} → {draft.station} · {draft.type.toUpperCase()}</strong>
   <pre>{draft.body}</pre><button type="button" onClick={()=>review(null)}>Cancel</button>
   <button className="radio-send" type="button" disabled={!r.enabled||r.busy||!!validate(draft,r.caller)} onClick={()=>{void r.transmit(draft);review(null);open("Inbox");}}>Confirm and send</button></div>}
  {tab==="Inbox"&&<><div className="radio-tools"><button disabled={r.busy||!r.enabled} onClick={()=>void r.poll()}>Check inbox</button><button disabled={!r.unread.length} onClick={r.markRead}>Mark all read</button></div>
   {!r.rows.length&&<p>No messages for this flight. The last 150 messages are saved on this device.</p>}
   {[...r.rows].reverse().map(m=>{
    const inbound=m.status==="received";
    const parsed=m.type==="cpdlc"?decode(m.packet):null;
    const final=r.rows.find(x=>x.replyTo===m.id&&x.status==="accepted"&&!x.packet.endsWith("/STANDBY"));
    return <article className={inbound?"":"outbound"} key={m.id}>
     <small>{!m.read?"● NEW · ":""}{inbound?"From":"To"} {m.from} · {m.type.toUpperCase()} · {m.receivedAt.slice(11,19)} UTC · {m.status==="accepted"?"Server accepted":m.status==="unknown"?"Delivery unknown":m.status}</small>
     <pre>{parsed?.body||m.packet}</pre>
     {parsed&&<small>Message {parsed.id}{parsed.reference?" · Reply to "+parsed.reference:""}</small>}
     {final&&<strong> · Replied {decode(final.packet)?.body}</strong>}
     {inbound&&!final&&parsed&&<div className="radio-tools">{parsed.choices.map(value=><button key={value} disabled={r.busy||!r.enabled||!!draft} onClick={()=>review(reply(m,value,r.sequence))}>{value}</button>)}</div>}
    </article>
   })}
  </>}
  {tab==="Request"&&<div className="radio-editor">
   <div className="radio-fields"><label>Message<select value={kind} onChange={e=>{select(e.target.value);to("");write("")}}>{["Departure","Oceanic","Telex"].map(k=><option key={k}>{k}</option>)}</select></label>
   <label>Station<input value={station} placeholder="Recipient callsign" maxLength={8} onChange={e=>to(e.target.value.trim().toUpperCase())}/></label></div>
   {kind==="Departure"&&<div className="radio-fields">{input("stand","Stand",10)}{input("atis","ATIS letter",1)}</div>}
   {kind==="Oceanic"&&<><p>Free-text telex only. Confirm the receiving station accepts this format.</p><div className="radio-fields">{input("fix","Entry fix",7)}{input("time","Entry UTC · HHMM",4)}{input("mach","Mach · two digits",2)}{input("fl","Flight level",3)}</div></>}
   {kind==="Telex"?<label>Message<textarea rows={5} value={body} maxLength={500} onChange={e=>write(e.target.value.toUpperCase())}/></label>:<pre>{text||"Complete the request fields to preview this message."}</pre>}
   {text&&problem&&<p>{problem}</p>}
   <button type="button" className="radio-send" disabled={!r.enabled||!!problem||r.busy||!!draft} onClick={()=>review(candidate)}>Review request</button>
  </div>}
  {tab==="Weather"&&<>{atis}{[...new Set([f.departure.icao,f.arrival.icao])].map(icao=><div className="radio-tools" key={icao}><strong>{icao}</strong>{(["metar","taf"] as const).map(k=><button key={k} disabled={r.busy||!r.enabled} onClick={()=>{void r.weather(icao,k);open("Inbox")}}>Request {k.toUpperCase()}</button>)}</div>)}</>}
  {tab==="Company"&&<><p>Local summaries · choose a recipient before sending a copy.</p>{company.map((t,i)=><article key={i}><pre>{t}</pre><button onClick={()=>{select("Telex");to("");write(t.replace(/·/g,"-"));open("Request")}}>Use as draft</button></article>)}</>}
 </section>
}
