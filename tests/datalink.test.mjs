import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const load=(name,transform=s=>s)=>{
 const source=transform(fs.readFileSync(new URL('../src/services/'+name+'.ts',import.meta.url),'utf8'));
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 return "data:text/javascript;base64,"+Buffer.from(compiled).toString('base64');
};
const url=load('datalink');
const {parseInbox,decode,reply,restore,received,validate,pdc,oceanic}=await import(url);
const {sendHoppieMessage,pollHoppieInbox}=await import(load('hoppieService',s=>s.replace('./datalink',url)));
const packet='ok {LPPC cpdlc {/data2/21//WU/CLIMB @FL350@}} {12 OPS telex {A\nB}}';
test('parse complete inbox and suppress duplicate CPDLC packets',()=>{
 const batch=parseInbox(packet);
 assert.equal(batch.length,2);
 assert.equal(batch[1].packet,'A\nB');
 const rows=received([],batch);
 assert.equal(received(rows,[batch[0]]).length,2);
 assert.equal(decode(batch[0].packet).body,'CLIMB  FL350');
 assert.deepEqual(parseInbox('ok'),[]);
 assert.throws(()=>parseInbox('error {bad logon}'));
 assert.throws(()=>parseInbox('ok malformed'));
});
test('replies retain reference and can only use a supported response type',()=>{
 const [m]=received([],parseInbox(packet));
 assert.equal(reply(m,'WILCO',7).body,'/data2/7/21/N/WILCO');
 assert.throws(()=>reply(m,'AFFIRM',7));
 assert.throws(()=>reply({...m,status:'accepted'},'UNABLE',7));
 assert.deepEqual(decode('/data2/5/20/N/OK').choices,[]);
 assert.deepEqual(decode('/data2/6//AN/CONFIRM').choices,['AFFIRM','NEGATIVE','STANDBY']);
});
test('a restart never replays an interrupted send',()=>{
 const [m]=received([],parseInbox(packet));
 assert.equal(restore(JSON.stringify([{...m,status:'sending'}]))[0].status,'unknown');
 assert.throws(()=>restore('[{}]'));
});
test('request formats require pilot inputs and refuse self-addressed transmissions',()=>{
 const d={aircraft:{icao:'A320'},departure:{icao:'LPPT'},arrival:{icao:'LPPR'},callsign:'TST201'};
 assert.match(pdc(d,'44','B'),/AT LPPT STAND 44\nATIS B/);
 assert.equal(pdc(d,'','B'),'');
 assert.equal(oceanic('TST201','DOGAL','2561','78','360'),'');
 assert.match(oceanic('TST201','DOGAL','1230','78','360'),/DOGAL 1230Z/);
 assert.ok(validate({station:'TST201',body:'HELLO'},'TST201'));
 assert.ok(validate({station:'OPS',body:'{bad}'},'TST201'));
 assert.equal(validate({station:'OPS',body:'HELLO'},'TST201'),'');
});
test('HTTP and service errors are not mistaken for accepted or empty results',async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>new Response('error {invalid logon}');
  await assert.rejects(sendHoppieMessage('fake','TST201','TEST','telex','TEST'),/declined/);
  globalThis.fetch=async()=>new Response('ok',{status:503});
  await assert.rejects(pollHoppieInbox('fake','TST201'),/unavailable/);
 }finally{globalThis.fetch=original;}
});
