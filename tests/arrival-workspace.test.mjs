import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
async function load(path) {const {outputText}=ts.transpileModule(fs.readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});return import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));}
const {runwayGeometry,approachWind,configurationReading,runwayId}=await load('../src/services/approach.ts');
const {flightCoaching}=await load('../src/services/flightCoaching.ts');
const {supportPackage,diagnosticEvent}=await load('../src/services/supportPackage.ts');
const rw={ident:'36',lat:0,lon:0,end_lat:.025,end_lon:0};
test('runway-relative position retains before/past threshold and left/right signs',()=>{
 const g=runwayGeometry(rw,{lat:-.03,lon:.001}); assert.ok(g.alongM < -3300);assert.ok(g.rightM > 110);assert.equal(g.bearingTrue,0);
 const other=runwayGeometry(rw,{lat:.01,lon:-.001});assert.ok(other.alongM>0);assert.ok(other.rightM<0);
 assert.equal(runwayGeometry(rw,{lat:-2,lon:0}).alongM,null);
 assert.equal(runwayGeometry({...rw,end_lat:0}),null);assert.equal(runwayGeometry({...rw,lat:89}),null);
 assert.equal(runwayId('RWY 09L'),runwayId('9L'));
});
test('runway geometry wraps the dateline and wind uses true runway bearing',()=>{
 const g=runwayGeometry({ident:'09',lat:0,lon:179.99,end_lat:0,end_lon:-179.99});assert.ok(g.lengthM>2000&&g.lengthM<2300);assert.equal(g.bearingTrue,90);
 const sim={connected:true,wind_dir_deg:90,wind_speed_kt:20};assert.equal(approachWind(sim,90).headwind,20);assert.equal(approachWind(sim,0).fromRight,20);
 assert.ok(approachWind({...sim,wind_dir_deg:270},90).headwind<0);assert.equal(approachWind({...sim,connected:false},0),null);assert.equal(approachWind({...sim,metric_availability:{wind_speed_kt:false}},0),null);
});
test('missing or disconnected switch data never appears as a measured OFF',()=>{
 assert.equal(configurationReading({connected:true},'gear_down','Down','Up'),'Not recorded');
 assert.equal(configurationReading({connected:true,gear_down:false},'gear_down','Down','Up'),'Up');
 assert.equal(configurationReading({connected:false,gear_down:true},'gear_down','Down','Up'),'Not recorded');
});
test('coaching distinguishes absent measurements and limited gate screens from successful flying',()=>{
 const missing=flightCoaching({departure:null,landing:null,rules:[],approachSamples:0});assert.equal(missing.good.length,0);assert.equal(missing.touchdown,null);assert.ok(missing.missing.includes('touchdown G-force'));
 const result=flightCoaching({departure:{qnh_match:true},landing:{stabilized_1000ft:true,stabilized_500ft:false,touchdown_vs_fpm:-150,touchdown_g_force:null,bounce_count:1},rules:[],approachSamples:20});assert.equal(result.good.length,2);assert.equal(result.attention.length,2);assert.equal(result.gForce,null);assert.equal(result.touchdown,-150);assert.ok(!result.missing.includes('detailed approach samples'));
});
test('support export omits credentials, locations, raw errors, messages and arbitrary nested context',()=>{
 const secret='SECRET-do-not-export'; const report=supportPackage({version:'0.2.10',provider:'msfs',sim:{connected:true,lat:45,lon:12,lvars:{[secret]:123},lvar_diagnostics:{source:'mobiflight',configured_count:24,extra:secret},metric_availability:{gear_down:false,[secret]:true},apiKey:secret},profileId:'fenix-a320',authenticated:true,connectionConfigured:true,phase:'approach',pendingSubmission:true,interrupted:false,departureSamples:10,approachSamples:25,events:[diagnosticEvent('simulator','connected'),{kind:'error',value:secret,at:new Date().toISOString()}],rules:[{phase:'approach',triggered_at:new Date().toISOString(),severity:'warning',points:-1,rule_name:secret,context:{apiKey:secret}}],error:'API key '+secret,demo:false,apiKey:secret});
 const text=JSON.stringify(report);assert.ok(!text.includes(secret));assert.equal(report.simulator.availability.gear_down,false);assert.equal(report.simulator.availability.flaps_pct,null);assert.equal(report.recent_events.length,1);assert.equal(report.connection.last_error_category,'authentication');assert.equal(report.recording.pending_submission,true);assert.ok(!('lat' in report.simulator));
});
test('support diagnostic values and timestamps are canonical, bounded and cannot carry raw text',()=>{
 assert.equal(diagnosticEvent('error','RAW SECRET'),null);
 const event=diagnosticEvent('error','network','Mon, 7 Dec 2026 10:00:00 GMT (secret)');assert.equal(event.at,'2026-12-07T10:00:00.000Z');assert.ok(!JSON.stringify(event).includes('secret'));
});
