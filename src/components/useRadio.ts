import {useEffect,useRef,useState} from "react";
import {pollHoppieInbox,sendHoppieMessage} from "../services/hoppieService";
import {decode,received,restore,stationOk,validate,type Draft,type Entry} from "../services/datalink";

type Mode="Off"|"Cockpit"|"ACARS";
export type RadioLink=ReturnType<typeof useRadio>;
export function useRadio(scope:string,caller:string,logon:string,allowed:boolean){
 const key="opensim_comms_v1:"+JSON.stringify([scope,caller]);
 const [mode,setMode]=useState<Mode>("Off"),[busy,setBusy]=useState(false),[notice,note]=useState(""),[warning,warn]=useState("");
 const lock=useRef(false),lastPoll=useRef(0),lastSend=useRef(0);
 const [messages,display]=useState<Entry[]>([]),cache=useRef<Entry[]>([]);
 const [ready,setReady]=useState("");
 const current=useRef(key);current.current=key;
 const connection=useRef({key,logon,allowed});
 if(connection.current.key!==key||connection.current.logon!==logon||connection.current.allowed!==allowed)
   connection.current={key,logon,allowed};
 const session=connection.current;
 const valid=allowed&&!!scope&&stationOk(caller)&&!!logon.trim();
 const enabled=valid&&ready===key&&mode==="ACARS";
 useEffect(()=>{
   setMode("Off");note("");warn("");lastPoll.current=0;
   try{cache.current=scope?restore(localStorage.getItem(key)):[];setReady(key);}
   catch{cache.current=[];setReady("");warn("Saved communications unreadable. Receiver disabled to preserve the original history.");}
   display(cache.current);
 },[key]);
 useEffect(()=>{setMode("Off");},[logon,allowed]);
 function save(entries:Entry[]){
   if(current.current!==key)return;
   cache.current=entries;display(entries);
   try{localStorage.setItem(key,JSON.stringify(entries));warn("");}
   catch{warn("Storage unavailable. History is temporary until the app closes.");}
 }
 function choose(next:Mode){if(!lock.current){setMode(next);note("");}}
 async function run(task:()=>Promise<void>){
   if(!enabled||lock.current||key!==current.current||connection.current!==session)return;
   lock.current=true;setBusy(true);note("");
   try{await task();}catch(e){if(current.current===key&&connection.current===session)note(e instanceof Error&&/^(Hoppie|Poll rejected|Unexpected Hoppie|Inbox checked|Check the|Wait a moment|This clearance|No weather)/.test(e.message)?e.message:"Communication failed. Check the station log before resending.");}
   finally{lock.current=false;setBusy(false);}
 }
 function poll(){return run(async()=>{
   if(Date.now()-lastPoll.current<45000){note("Inbox checked recently. Automatic checks continue.");return;}
   lastPoll.current=Date.now();
   const batch=await pollHoppieInbox(logon,caller);
   if(current.current!==key||connection.current!==session)return;
   if(batch.length)save(received(cache.current,batch));
   note("Checked "+new Date().toISOString().slice(11,19)+" UTC");
 });}
 useEffect(()=>{
   if(!enabled)return;
   let stopped=false,timer:number;
   function schedule(ms:number){
    timer=window.setTimeout(async()=>{await poll();if(!stopped)schedule(45000+Math.random()*30000);},ms);
   }
   schedule(Math.max(100,45000-(Date.now()-lastPoll.current)));
   return ()=>{stopped=true;clearTimeout(timer);};
 },[enabled,key,logon]);
 function transmit(d:Draft){
   return run(async()=>{
    const problem=validate(d,caller);if(problem)throw Error(problem);
    if(Date.now()-lastSend.current<3000)throw Error("Wait a moment before sending another message.");
    if(d.replyTo&&cache.current.some(m=>m.replyTo===d.replyTo&&m.status==="accepted"&&!m.packet.endsWith("/STANDBY")))throw Error("This clearance already has a final response.");
    const entry:Entry={id:crypto.randomUUID(),from:d.station,type:d.type,packet:d.body,replyTo:d.replyTo,receivedAt:new Date().toISOString(),read:true,status:"sending"};
    save([...cache.current.slice(-149),entry]);lastSend.current=Date.now();
    let accepted=false;
    try{await sendHoppieMessage(logon,caller,d.station,d.type,d.body);accepted=true;}
    finally{
     if(current.current===key){
       save(cache.current.map(m=>m.id===entry.id?{...m,status:accepted?"accepted":"unknown"}:m));
       note(accepted?"Accepted by Hoppie. Delivery unconfirmed.":"Delivery unknown. Verify before resending.");
     }
    }
   });
 }
 function weather(icao:string,kind:"metar"|"taf"){
  return run(async()=>{
   if(!/^[A-Z0-9]{4}$/.test(icao))throw Error("Check airport code.");
   const response=await sendHoppieMessage(logon,caller,"SERVER","inforeq",kind+" "+icao);
   if(current.current!==key||connection.current!==session)return;
   const packet=response.slice(2).trim().replace(/^\{([\s\S]*)\}$/,"$1").trim();
   if(!packet)throw Error("No weather returned for "+icao+".");
   save(received(cache.current,[{from:icao,type:kind,packet,receivedAt:new Date().toISOString()}]));
  });
 }
 const rows=ready===key?messages:[];
 const unread=rows.filter(m=>!m.read);
 const sequence=1+Math.max(0,...rows.map(m=>m.status!=="received"&&m.type==="cpdlc"?Number(decode(m.packet)?.id??0):0));
 return {key,rows,caller,mode,valid,enabled,choose,unread,busy,notice,warning,poll,weather,transmit,sequence,
 markRead:()=>save(cache.current.map(m=>({...m,read:true})))};
}
