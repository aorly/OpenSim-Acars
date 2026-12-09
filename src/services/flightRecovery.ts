import type {FlightFinishResponse, PersistedFlightSession} from "../types/acars";
type Store = Pick<Storage,"getItem"|"setItem">;
export interface SubmissionReceipt {pirep_id:string; callsign:string; departure:string; arrival:string; received_at:string; result:FlightFinishResponse}
const key=(account:string)=>"opensim_submission_receipts_v1:"+account;
export function submissionReceipts(storage:Store,account:string):SubmissionReceipt[]{
 const raw=storage.getItem(key(account));if(!raw)return [];
 const data:unknown=JSON.parse(raw);if(!Array.isArray(data))throw new Error("Saved receipts could not be read. The flight recording has been retained.");
 return data.filter((r):r is SubmissionReceipt=>r&&typeof r.pirep_id==="string"&&[r.callsign,r.departure,r.arrival].every(v=>typeof v==='string')&&typeof r.received_at==="string"&&Number.isFinite(Date.parse(r.received_at))&&r.result?.trace_stored===true&&r.result.pirep_id===r.pirep_id&&typeof r.result.debrief_url==="string").slice(0,20);
}
export function saveSubmissionReceipt(storage:Store,account:string,session:PersistedFlightSession,result:FlightFinishResponse,now=new Date().toISOString()){
 if(!result.trace_stored||result.pirep_id!==session.pirep_id)throw new Error("The airline has not confirmed this report and its detailed recording. Your saved submission is retained.");
 const receipt:SubmissionReceipt={pirep_id:session.pirep_id,callsign:session.dispatch.callsign,departure:session.dispatch.departure.icao,arrival:session.dispatch.arrival.icao,received_at:now,result};
 const receipts=[receipt,...submissionReceipts(storage,account).filter(r=>r.pirep_id!==receipt.pirep_id)].slice(0,20);
 storage.setItem(key(account),JSON.stringify(receipts));return receipts;
}
export function recoveryIdentity(session:PersistedFlightSession,apiUrl:string,pilotId:string|number):string|null{
 const normalize=(s:string)=>{try{const u=new URL(s);return u.origin+u.pathname.replace(/\/+$/,"");}catch{return s.replace(/\/+$/,"");}};
 if(session.api_base_url&&normalize(session.api_base_url)!==normalize(apiUrl))return "Connect to the original airline to recover this flight.";
 if(session.pilot_id!==undefined&&String(session.pilot_id)!==String(pilotId))return "Sign in as the pilot who recorded this flight.";
 return null;
}
export async function submitSavedRecording({session,account,storage,save,send,clear,now=new Date().toISOString()}:{session:PersistedFlightSession;account:string;storage:Store;save:(s:PersistedFlightSession)=>Promise<void>;send:(id:string,payload:Record<string,unknown>)=>Promise<FlightFinishResponse>;clear:()=>Promise<void>;now?:string}){
 const existing=submissionReceipts(storage,account).find(r=>r.pirep_id===session.pirep_id);
 // A durable receipt wins over an interrupted cleanup: never send the report again.
 if(existing){await clear();return {result:existing.result,receipts:submissionReceipts(storage,account)};}
 if(!session.pending_finish_payload)throw new Error("This recording is still a flight in progress. Resume it before filing.");
 const attempt={...session,saved_at:now,submission:{attempts:(session.submission?.attempts??0)+1,last_attempt_at:now}};
 await save(attempt);
 try{
  const result=await send(session.pirep_id,session.pending_finish_payload);
  const receipts=saveSubmissionReceipt(storage,account,attempt,result);
  await clear();return {result,receipts};
 }catch(error){
  const message=error instanceof Error?error.message:"Submission failed";
  await save({...attempt,submission:{...attempt.submission,last_error:message}}).catch(()=>{});
  throw error;
 }
}

export function debriefLink(apiBase:string,pirepId:string,supplied:string){
  const host=new URL(apiBase).hostname;
  if(host==='jetsgoportugal.pt' || host==='www.jetsgoportugal.pt')
    return 'https://www.jetsgoportugal.pt/explore-preview/report/'+encodeURIComponent(pirepId);
  return supplied;
}
