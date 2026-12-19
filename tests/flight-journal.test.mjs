import test from "node:test";import assert from "node:assert/strict";import fs from "node:fs";import ts from "typescript";
const compiled=ts.transpileModule(fs.readFileSync(new URL('../src/engine/journal.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;const {loadInterruptedFlight,saveFlightSnapshot,clearFlightJournal}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const key='jgo_acars_active_flight_v1';const data=new Map();globalThis.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
const valid={pirep_id:'saved',dispatch:{departure:{icao:'LPPT'},arrival:{icao:'LSGG'}},phase:'shutdown',oooi:{},rule_events:[],departure_metrics:{},landing_metrics:{},pending_finish_payload:{trace:'same'}};
test('browser journal keeps a frozen submission checkpoint and clears only through explicit completion',async()=>{await saveFlightSnapshot(valid);assert.deepEqual(await loadInterruptedFlight(),valid);await clearFlightJournal();assert.equal(await loadInterruptedFlight(),null);});
test('corrupt or wrong-shape data is preserved and blocks a replacement flight',async()=>{for(const text of ['broken JSON','{}','null']){data.set(key,text);await assert.rejects(loadInterruptedFlight(),/unreadable/);assert.equal(data.get(key),text);}data.clear();});
test('browser quota failure is surfaced instead of claiming the recording was saved',async()=>{const set=localStorage.setItem;localStorage.setItem=()=>{throw Error('quota')};await assert.rejects(saveFlightSnapshot(valid),/quota/);localStorage.setItem=set;});

test("quota failure cannot leave a stale browser checkpoint after a durable native save",async()=>{
 const src=compiled.replace('import("@tauri-apps/api/core")','Promise.resolve({invoke:async()=>{globalThis.didSave=true}})');
 const native=await import("data:text/javascript;base64,"+Buffer.from(src+"\n// native test").toString("base64"));
 const set=localStorage.setItem;globalThis.window={__TAURI_INTERNALS__:{}};
 try{
  data.set(key,"stale");localStorage.setItem=()=>{throw Error("quota")};
  await native.saveFlightSnapshot(valid);
  assert.equal(globalThis.didSave,true);assert.equal(data.has(key),false);
 }finally{delete globalThis.window;delete globalThis.didSave;localStorage.setItem=set}
});
