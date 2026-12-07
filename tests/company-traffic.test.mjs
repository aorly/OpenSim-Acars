import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const {outputText}=ts.transpileModule(fs.readFileSync(new URL('../src/services/networkService.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {isOwnTraffic,fetchCompanyTraffic}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const own={callsigns:['48AA','JGO48AA'],pilotId:5,pirepId:'report-5'};
test('own company traffic is removed by authenticated pilot or report even when callsign differs',()=>{
 assert.equal(isOwnTraffic({ident:'JGO001',user:{id:5}},own),true);
 assert.equal(isOwnTraffic({ident:'DIFFERENT',pirep:{user_id:'5'}},own),true);
 assert.equal(isOwnTraffic({pirep_id:'report-5'},own),true);
 assert.equal(isOwnTraffic({flight_number:'JGO 48-AA'},own),true);
 assert.equal(isOwnTraffic({ident:'OTHER',user:{id:6}},own),false);
 assert.equal(isOwnTraffic({ident:''},{callsigns:['']}),false);
});
test('company API integration removes own flight while keeping other pilots at identical coordinates',async()=>{
 const previous=globalThis.fetch;globalThis.fetch=async()=>({ok:true,text:async()=>JSON.stringify({data:[{ident:'JGO001',user:{id:5},position:{lat:58,lon:5}},{ident:'OTHER',user:{id:6},position:{lat:58,lon:5}}]})});
 try {const result=await fetchCompanyTraffic('https://example.test/api/v1/acars','test-key',own);assert.equal(result.length,1);assert.equal(result[0].callsign,'OTHER');}finally{globalThis.fetch=previous;}
});
