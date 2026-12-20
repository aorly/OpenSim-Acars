import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const load=(name,transform=s=>s)=>{
 const source=transform(fs.readFileSync(new URL('../src/services/'+name+'.ts',import.meta.url),'utf8'));
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 return "data:text/javascript;base64,"+Buffer.from(compiled).toString('base64');
};
const geometry=load("routeGeometry");
const {routePoints}=await import(geometry);
const {calculate,sampleHistory,measuredRate}=await import(load('performance',s=>s.replace('./routeGeometry',geometry)));
const {submitSavedRecording,retryDelay,transientFailure}=await import(load('flightRecovery'));
const now=Date.parse('2026-12-01T10:00:00Z');
const flight={pirep_id:'Test01',pilot_id:41,api_base_url:'https://test.invalid/api',pending_finish_payload:{phase_traces:{whole_flight:{samples:[[1],[2]]},lvar_events:[{}]}},dispatch:{callsign:'Test',departure:{icao:'A'},arrival:{icao:'B'}}};
test('missing samples or event counts keep the frozen recording',async()=>{
 const saved=[];
 await assert.rejects(submitSavedRecording({session:flight,account:"test",storage:{getItem:()=>null,setItem:()=>assert.fail()},save:async s=>saved.push(s),send:async()=>({pirep_id:'Test01',trace_stored:true,recording_counts:{departure:0,approach_landing:0,whole_flight:2,lvar_events:0}}),clear:async()=>assert.fail(),allowRetry:true}),/lvar_events/);
 assert.equal(saved.at(-1).submission.retryable,false);
});
test('only transient errors with a frozen session retry and backoff stops',async()=>{
 let saved;
 await assert.rejects(submitSavedRecording({session:flight,account:"test",storage:{getItem:()=>null},save:async s=>saved=s,send:async()=>{throw Error("Network error reaching endpoint")},clear:async()=>assert.fail(),allowRetry:true,now:new Date(now).toISOString()}));
 assert.equal(retryDelay(saved,now),15000);
 assert.equal(retryDelay({...saved,demo:true},now),null);
 assert.equal(retryDelay({...saved,pilot_id:undefined},now),null);
 assert.equal(retryDelay({...saved,pending_finish_payload:undefined},now),null);
 saved.submission.attempts=6;
 assert.equal(retryDelay(saved,now),null);
 assert.equal(transientFailure({status:422}),false);
 assert.equal(transientFailure({status:401}),false);
 assert.equal(transientFailure({status:503}),true);
});
const dispatch={departure:{lat:0,lon:0},arrival:{lat:0,lon:5,elevation_ft:0},simbrief:{waypoints:[{ident:"TOD",lat:0,lon:4}],loadsheet:{units:'lbs',est_zfw:100000,fuel_landing:10000,sta_utc:"2026-12-01T11:00:00Z"}}};
const snap={connected:true,on_ground:false,sim_rate:1,lat:0,lon:1,gs_kt:240,fuel_kg:6000,altitude_msl_ft:30000};
let history=[];
for(let i=0;i<=12;i++)history=sampleHistory(history,{...snap,fuel_kg:6030-i*2.5},now-60000+i*5000,50+i);
const compute=(changes={},phase='cruise')=>calculate(dispatch,{...snap,...changes},phase,true,{block_off_fuel_kg:7000},routePoints(dispatch),history,now);
test('ETA uses projected route distance, recorded fuel trend and correct units',()=>{
 const d=compute();
 assert.equal(Math.round(d.burn),1800);assert.equal(d.used,1000);assert.equal(Math.round(d.descent),180);
 assert.equal(d.diff,0);assert.equal(Math.round(d.plannedArrival),4536);assert.ok(Math.abs(d.predicted-4200)<3);
 assert.ok(Math.abs(d.weight-49559)<4);
});
test('no extrapolation through gaps, paused flight, accelerated sim or off-route',()=>{
 for(const patch of [{connected:false},{lat:10},{is_paused:true},{on_ground:true},{sim_rate:2}])assert.equal(compute(patch).eta,null);
 assert.equal(measuredRate(sampleHistory(history,snap,now+30000,65),now+30000),null);
 assert.equal(measuredRate(history.slice(2),now),null);
 assert.equal(compute({},'go_around').predicted,null);
});
test('approach indicators only reflect reported conditions on final',()=>{
 const patch={altitude_agl_ft:450,gear_down:false,bank_deg:22,vs_fpm:-1300};
 assert.equal(compute(patch,'approach').flags.length,3);
 assert.deepEqual(compute(patch,'cruise').flags,[]);
 assert.deepEqual(compute({...patch,altitude_agl_ft:2100},'approach').flags,[]);
});

test('missing final approach telemetry cannot produce an alert or an all-clear',()=>{
 const state={altitude_agl_ft:450,vs_fpm:-1300,gear_down:false,bank_deg:0,stall_warning:false,overspeed_warning:false,metric_availability:{gear_down:false,vs_fpm:false}};
 const result=compute(state,'approach');
 assert.deepEqual(result.flags,[]);
 assert.deepEqual(result.missing,['sink','gear']);
 for(const patch of [{is_paused:true},{connected:false},{on_ground:true},{metric_availability:{altitude_agl_ft:false}}])assert.equal(compute({...state,...patch},'approach').approach,false);
 assert.equal(compute(state,'go_around').approach,false);
});

test("slew and unavailable simulator channels never produce a live prediction",()=>{
 for(const patch of [{is_slew:true},{metric_availability:{lat:false}},{metric_availability:{gs_kt:false}},{metric_availability:{on_ground:false}}])assert.equal(compute(patch).eta,null);
 assert.equal(compute({metric_availability:{fuel_kg:false}}).predicted,null);
 assert.equal(compute({is_slew:true,altitude_agl_ft:450},"approach").approach,false);
 assert.equal(sampleHistory(history,{...snap,on_ground:true},now+10000,70),history);
});

test("profile alerts need measured flight data and real navlog fixes",()=>{
 const flight={...dispatch,simbrief:{waypoints:[{ident:"A",lat:0,lon:1,altitude_ft:32000},{ident:"B",lat:0,lon:3,altitude_ft:34000}]}};
 const run=(s={})=>calculate(flight,{...snap,lon:2,...s},"cruise",true,null,routePoints(flight),history,now);
 assert.equal(run().altitudeError,-3000);
 assert.equal(run({lat:0.25}).altitudeError,null);
 assert.match(run({lat:0.25}).deviations.join(),/route/);
 assert.equal(run({metric_availability:{altitude_msl_ft:false}}).altitudeError,null);
 assert.deepEqual(run({is_paused:true}).deviations,[]);
});
