import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {invoke} from "@tauri-apps/api/core";
import {FlightEditor} from "./FlightEditor";
import type {BookingApi} from "../services/acarsApi";

type Progress={flight:string;tail:number;message:string;waiting:boolean};
type Planner={api:BookingApi;progress:Progress|null;start:(flight:string,tail:number,prepared?:string)=>Promise<void>;stop:()=>void};
const Context=createContext<Planner|null>(null);

export function PlanningProvider({api,refresh,children}:{api:BookingApi|null;refresh:(flight:string,tail:number)=>Promise<void>;children:ReactNode}){
 const [progress,setProgress]=useState<Progress|null>(null);
 const active=useRef<AbortController|null>(null);
 const refreshRef=useRef(refresh);
 refreshRef.current=refresh;
 function stop(){
   active.current?.abort();
   active.current=null;
   setProgress(null);
 }
 useEffect(()=>{setProgress(null);return ()=>{active.current?.abort();active.current=null}},[api]);
 async function start(flight:string,tail:number,prepared?:string){
   if(!api?.planStart||!api.planStatus||active.current)return;
   const operation=new AbortController();
   active.current=operation;
   const current=()=>active.current===operation;
   function show(message:string,waiting=true){if(current())setProgress({flight,tail,message,waiting})}
   async function load(){
     await refreshRef.current(flight,tail);
     if(current())window.dispatchEvent(new CustomEvent("opensim:planned",{detail:{flight,tail}}));
   }
   show("Preparing your booked aircraft and load…");
   try{
     const plan=prepared?{ticket:prepared}:await api.planStart(flight,tail);
     if(!current())return;
     if("saved" in plan && plan.saved===true){
       try{await load();show("Existing plan loaded. Open Briefing to review it.",false);}
       catch{show("A saved plan is available. Refresh dispatch to load it.",false);}
       return;
     }
     if(!("ticket" in plan))throw Error("Invalid planning response.");
     const {ticket}=plan;
     if(!/^[a-f0-9]{64}$/.test(ticket))throw Error("Invalid planning link.");
     await invoke("open_external_url",{url:api.planningUrl(ticket)});
     show("Review the flight in your browser. ACARS will load the plan automatically.");
     const deadline=Date.now()+900000;
     let retries=0,misses=0;
     while(current()&&Date.now()<deadline){
       await new Promise(resolve=>setTimeout(resolve,6000));
       if(!current())return;
       let state;
       try{
         state=(await api.planStatus(ticket)).state;
         misses=0;
       }catch(error){
         if((error as {status?:number}).status||++misses>=3)throw error;
         show("Reconnecting to dispatch…");
         continue;
       }
       if(!current())return;
       if(state==="saved"){
         try{await load();show("Plan saved. Check Briefing for the latest dispatch.",false);}
         catch{show("Plan saved. Refresh dispatch to load it.",false);}
         return;
       }
       if(state==="ready"){
         if(++retries>=6)throw Error("No plan received. Check that SimBrief finished generating.");
         show("Retrieving the flight plan…");
       }else if(state==="launched")show("Finish in SimBrief and keep the planning tab open.");
     }
     show("Planning expired. Request a new plan.",false);
   }catch(error){
     const status=(error as {status?:number}).status;
     show(status===404||status===405?"This airline requires the full planner.":status===409||status===410||status===503?
       (error as Error).message:"Quick planning unavailable. Try again or open the full planner.",false);
   }finally{if(current())active.current=null;}
 }
 return <Context.Provider value={api?.planStart ? {api,progress,start,stop} : null}>{children}</Context.Provider>;
}

export function PlanningButton({flight,tail,disabled}:{flight:string;tail:number;disabled:boolean}){
 const [message,setMessage]=useState("");
 const [editing,setEditing]=useState(false);
 const planner=useContext(Context);
 const progress=planner?.progress;
 const pending=!!progress?.waiting;
 const same=progress?.flight===flight&&progress.tail===tail;
 async function advanced(){
   try{await invoke("open_planning",{flight,tail});setMessage("Finish in the airline window, then refresh dispatch.");}
   catch{setMessage("Close any other planning window, then try again.");}
 }
 return <div className="trip-plan">
   {planner&&<button type="button" className="efb-pill-btn" disabled={disabled||pending||!flight||!tail}
     onClick={()=>{setMessage("");void planner.start(flight,tail)}}>{pending?"Waiting for SimBrief…":"Plan with SimBrief ↗"}</button>}
   {planner&&!pending&&<>
     <button type="button" className="efb-pill-btn" disabled={disabled||!flight||!tail} onClick={()=>{setMessage("");setEditing(true)}}>Edit flight plan</button>
     {editing&&!disabled&&<FlightEditor key={flight+":"+tail} api={planner.api} flight={flight} tail={tail}
       close={()=>setEditing(false)} ready={ticket=>{setEditing(false);void planner.start(flight,tail,ticket)}}/>}
   </>}
   {pending?<button className="efb-pill-btn" type="button" onClick={planner!.stop}>Stop waiting</button>:
    <button className="efb-pill-btn" type="button" disabled={disabled||!flight||!tail} onClick={()=>void advanced()}>Full airline planner ↗</button>}
   {(message||same||pending)&&<small role="status">{message||(same?progress?.message:"Another booking is being planned.")}</small>}
 </div>;
}
