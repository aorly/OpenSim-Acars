import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/engine/airacCache.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {syncAiracPackIfNeeded:load}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
test('download credentials, integrity, airport validation and cached fallback',async()=>{
 const store=new Map();const oldFetch=globalThis.fetch;
 const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}});
 const base='https://airline.test/api/v1/acars',remote='https://cdn.test/pack';
 const pack={cycle:'2612',airports:[{icao:'LPPT',lat:38.77,lon:-9.13}]};
 let bytes=gzipSync(JSON.stringify(pack)),calls=[];
 globalThis.fetch=async(url,options)=>{calls.push(options);return new Response(bytes);};
 const hash=()=>createHash('sha256').update(bytes).digest('hex');
 try{
   assert.equal(await load('2612',remote,'fixture',base,'',bytes.length),null);
   assert.equal(calls.length,0);
   assert.deepEqual(await load('2612',remote,'fixture',base,hash(),bytes.length),pack);
   assert.deepEqual(calls[0].headers,{});assert.equal(calls[0].redirect,'error');
   assert.deepEqual(await load('2613',base+'/airac/pack','fixture',base,'0'.repeat(64),bytes.length),pack);
   assert.equal(calls[1].headers['X-API-Key'],'fixture');
   assert.deepEqual(await load('2613',remote,'fixture',base,hash(),20*1024*1024),pack);assert.equal(calls.length,2);
   bytes=gzipSync(JSON.stringify({cycle:'2613',airports:[{icao:'LPPT',lat:999,lon:0}]}));
   assert.deepEqual(await load('2613',remote,'fixture',base,hash(),bytes.length),pack);
 }finally{globalThis.fetch=oldFetch;if(previous)Object.defineProperty(globalThis,'localStorage',previous);else delete globalThis.localStorage;}
});
