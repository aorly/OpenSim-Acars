import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
const source=await readFile(new URL('../src/engine/flightEngine.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {FlightEngine,cabinReading,advanceCabin,emptyCabin}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
function fixture(){
 const c=emptyCabin();let prev=null;
 const tick=(ms,extra={},rough=false,phase="cruise")=>{
   const s={connected:true,on_ground:false,seatbelts_on:false,...extra};
   const r=cabinReading(s,rough,phase,ms);
   advanceCabin(c,prev,r,s);prev=r;
 };
 return {c,tick};
}
test('cabin counts known off only and separates missing turbulence',()=>{
 const {tick,c}=fixture();tick(0);tick(1000);tick(2000,{metric_availability:{seatbelts_on:false}},null);
 assert.equal(c.air,2000);assert.equal(c.off,1000);assert.equal(c.signKnown,1000);assert.equal(c.rideKnown,1000);
});
test('ground, paused, slew, disconnected and long gaps do not count',()=>{
 const {tick,c}=fixture();tick(0);tick(1000,{on_ground:true});tick(2000,{is_paused:true});tick(3000,{is_slew:true});tick(4000,{connected:false});tick(5000);tick(10000);assert.equal(c.air,0);
});
test('service pauses for bumps and sign, completion announced once',()=>{
 const {tick,c}=fixture();tick(0);tick(1000,{},true);tick(2000,{},true);tick(3000,{seatbelts_on:true});tick(4000);
 assert.equal(c.rough,2000);assert.equal(c.service,0);
 for(let i=5;i<1210;i++)tick(i*1000);
 assert.equal(c.events.filter(e=>e.text.includes("completed")).length,1);
});
test('GSX totals need ready bridge and correct phase',()=>{
 const {tick,c}=fixture(),s={on_ground:true,lvars:{FSDT_GSX_NUMPASSENGERS_BOARDING_TOTAL:34,FSDT_GSX_NUMPASSENGERS_DEBOARDING_TOTAL:21}};
 tick(0,s,false,"boarding");assert.equal(c.boarded,null);
 s.lvar_status="ready";tick(1000,s,false,"boarding");assert.equal(c.boarded,34);assert.equal(c.exited,null);
 tick(2000,s,false,"shutdown");assert.equal(c.exited,21);
});
test('engine checkpoint preserves cabin data without counting downtime',()=>{
 const newEngine=()=>new FlightEngine(180,{version:"test",base_score:100,rules:[]});
 const e=newEngine();e.cabin.off=5200;e.cabin.air=6000;e.cabin.signKnown=6000;
 const recording=JSON.parse(JSON.stringify(e.checkpointRecording()));
 const r=newEngine();r.restore({phase:"cruise",oooi:e.oooi,initialFuelKg:4000,distanceFlownNm:50,ruleEvents:[],departureMetrics:e.departureMetrics,landingMetrics:e.landingMetrics,recording});
 assert.deepEqual(r.cabin,e.cabin);assert.equal(r.cabinPrev,null);
});

test("a restarted boarding counter replaces a stale high reading",()=>{
 const {tick,c}=fixture();
 const s=n=>({on_ground:true,lvar_status:"ready",lvars:{FSDT_GSX_NUMPASSENGERS_BOARDING_TOTAL:n}});
 tick(0,s(119),false,"boarding");tick(250,s(3),false,"boarding");
 assert.equal(c.boarded,3);
});
