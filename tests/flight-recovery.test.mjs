import test from "node:test";import assert from "node:assert/strict";import fs from "node:fs";import ts from "typescript";
const source=fs.readFileSync(new URL('../src/services/flightRecovery.ts',import.meta.url),'utf8');const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {debriefLink,recoveryIdentity,submissionReceipts,saveSubmissionReceipt,submitSavedRecording}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const store=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
const session=()=>({pirep_id:'report1',pilot_id:1,api_base_url:'https://airline.test/api/v1/acars',dispatch:{callsign:'TEST1',departure:{icao:'LPPT'},arrival:{icao:'LSGG'}},pending_finish_payload:{summary:{flight_time_sec:500},phase_traces:{recording_id:'original'}}});
const result={pirep_id:'report1',trace_stored:true,score:95,state:1,debrief_url:'https://airline.test/report/report1'};
const now='2026-12-07T18:00:00Z';
test('recovery enforces airline and known pilot identity while allowing legacy recordings',()=>{assert.equal(recoveryIdentity(session(),'https://airline.test/api/v1/acars/',1),null);assert.match(recoveryIdentity(session(),'https://other.test',1),/original airline/);assert.match(recoveryIdentity(session(),session().api_base_url,2),/pilot/);assert.equal(recoveryIdentity({pirep_id:'legacy'},session().api_base_url,1),null);});
test('save precedes network, a verified receipt precedes cleanup, and retry retains exact payload identity',async()=>{const storage=store(),s=session(),order=[];const response=await submitSavedRecording({session:s,account:'pilot1',storage,now,save:async v=>{order.push('save');assert.equal(v.pending_finish_payload,s.pending_finish_payload);assert.equal(v.submission.attempts,1);},send:async(id,p)=>{order.push('send');assert.equal(id,s.pirep_id);assert.equal(p,s.pending_finish_payload);return result;},clear:async()=>{order.push('clear');assert.equal(submissionReceipts(storage,'pilot1')[0].pirep_id,s.pirep_id);}});assert.deepEqual(order,['save','send','clear']);assert.equal(response.result,result);assert.equal(submissionReceipts(storage,'otherPilot').length,0);});
test('failed uploads retain the frozen payload and durable attempt details without clearing',async()=>{const saved=[],s=session();await assert.rejects(submitSavedRecording({session:s,account:'p',storage:store(),now,save:async v=>saved.push(v),send:async()=>{throw Error('offline')},clear:async()=>assert.fail('cleared')}),/offline/);assert.equal(saved.length,2);assert.equal(saved[1].submission.last_error,'offline');assert.equal(saved[1].pending_finish_payload,s.pending_finish_payload);});
test('storage failure blocks network submission and never clears the recording',async()=>{await assert.rejects(submitSavedRecording({session:session(),account:'p',storage:store(),save:async()=>{throw Error('disk full')},send:async()=>assert.fail('sent'),clear:async()=>assert.fail('cleared')}),/disk full/);});
test('a durable receipt allows cleanup after restart without refiling the flight',async()=>{const storage=store(),s=session();saveSubmissionReceipt(storage,'p',s,result,now);let cleared=false;await submitSavedRecording({session:s,account:'p',storage,save:async()=>assert.fail('rewritten'),send:async()=>assert.fail('refiled'),clear:async()=>{cleared=true}});assert.equal(cleared,true);assert.equal(submissionReceipts(storage,'p').length,1);});
test('mismatched or missing recording receipts cannot destroy a saved submission',async()=>{for(const r of [{...result,pirep_id:'other'},{...result,trace_stored:false}])await assert.rejects(submitSavedRecording({session:session(),account:'p',storage:store(),save:async()=>{},send:async()=>r,clear:async()=>assert.fail('cleared')}),/not confirmed/);});
test('a receipt storage failure keeps the recording and allows retry with the same report',async()=>{await assert.rejects(submitSavedRecording({session:session(),account:'p',storage:{getItem:()=>null,setItem:()=>{throw Error('quota exceeded')}},save:async()=>{},send:async()=>result,clear:async()=>assert.fail('cleared')}),/quota/);});
test('cleanup failure retains the receipt so a later retry skips the server',async()=>{const storage=store();await assert.rejects(submitSavedRecording({session:session(),account:'p',storage,save:async()=>{},send:async()=>result,clear:async()=>{throw Error('locked')}}),/locked/);assert.equal(submissionReceipts(storage,'p').length,1);});
test('unfinished recordings cannot be uploaded through retry and receipts stay bounded',async()=>{await assert.rejects(submitSavedRecording({session:{...session(),pending_finish_payload:undefined},account:'p',storage:store(),save:async()=>assert.fail(),send:async()=>assert.fail(),clear:async()=>assert.fail()}),/in progress/);const storage=store();for(let i=0;i<25;i++)saveSubmissionReceipt(storage,'p',{...session(),pirep_id:String(i)},{...result,pirep_id:String(i)},now);assert.equal(submissionReceipts(storage,'p').length,20);assert.equal(submissionReceipts(storage,'p')[0].pirep_id,'24');});

test('current and saved JetsGo receipts use the React report for the filed PIREP',()=>{
  const base='https://www.jetsgoportugal.pt/api/v1/acars';
  for(const id of ['pGgNk66vxVyDpO2K','anotherFlight123']){
    assert.equal(debriefLink(base,id,'https://www.jetsgoportugal.pt/pireps/'+id),
      'https://www.jetsgoportugal.pt/explore-preview/report/'+id);
  }
  assert.equal(debriefLink(session().api_base_url,'report1',result.debrief_url),result.debrief_url);
});

test("standard filing needs explicit summary mode and can retry local cleanup without resending",async()=>{
 const storage=store(), s={...session(),summary_only:true}, r={...result,summary_only:true,trace_stored:false};
 const input={session:s,account:"s",storage,save:async()=>{},send:async()=>r,clear:async()=>{throw Error("storage full")}};
 await assert.rejects(submitSavedRecording({...input,session:session()}),/not confirmed/);
 await assert.rejects(submitSavedRecording(input),/storage full/);
 assert.equal(submissionReceipts(storage,"s")[0].result.trace_stored,false);
 await submitSavedRecording({...input,send:()=>assert.fail("duplicate"),clear:async()=>{}});
});
