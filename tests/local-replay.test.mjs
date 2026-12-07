import test from "node:test";import assert from "node:assert/strict";import fs from "node:fs";import ts from "typescript";
const options={module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022};
const engine=ts.transpileModule(fs.readFileSync(new URL('../src/engine/flightEngine.ts',import.meta.url),'utf8'),{compilerOptions:options}).outputText;
const engineUrl='data:text/javascript;base64,'+Buffer.from(engine).toString('base64');
const source=fs.readFileSync(new URL('../src/services/localReplay.ts',import.meta.url),'utf8').replace('"../engine/flightEngine"',JSON.stringify(engineUrl));
const {outputText}=ts.transpileModule(source,{compilerOptions:options});const {replayPoints,replayEvents,replayIndex,replayPath,replaySnapshot,ruleReplaySeries}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const {TRACE_COLUMNS}=await import(engineUrl);const row=(values)=>TRACE_COLUMNS.map(k=>values[k]??null);const start='2026-12-07T10:00:00Z';const origin=Date.parse(start);const segment=(samples,started_at=start)=>({started_at,samples,sample_hz:1});
test('replay combines real UTC origins, sorts, and prefers dense phase measurements',()=>{const recording={whole_flight:segment([row({t_ms:0,lat:40,lon:-8,gs_kt:100}),row({t_ms:5000,lat:41,lon:-8,alt_true_msl_ft:1000})]),departure:segment([row({t_ms:0,lat:40,lon:-8,gs_kt:105,gear_down:0})]),approach_landing:segment([row({t_ms:0,lat:42,lon:-8})],'2026-12-07T10:10:00Z')};const points=replayPoints(recording);assert.equal(points.length,3);assert.equal(points[0].time,origin);assert.equal(points[0].speed,105);assert.equal(points[0].gear,0);assert.equal(points[0].altitude,null);assert.equal(points[2].time,origin+600000);assert.equal(replayIndex(points,origin+3000),0);assert.equal(replayIndex(points,origin+5500),1);assert.equal(replaySnapshot(points[0]).heading_true,0);});
test('bad dates/positions and missing metrics stay unavailable; chart does not bridge missing data or long gaps',()=>{assert.deepEqual(replayPoints(null),[]);const recording={departure:segment([row({t_ms:0,lat:91,lon:181})]),approach_landing:segment([], 'bad date')};const points=replayPoints(recording);assert.equal(points[0].lat,null);assert.equal(replaySnapshot(points[0]).connected,false);const chart=[{time:0,altitude:100},{time:1000,altitude:null},{time:2000,altitude:150},{time:40000,altitude:200}];assert.equal((replayPath(chart,'altitude',1000).match(/M/g)||[]).length,3);});
test('rule and configuration events retain timestamps and measured OFF values',()=>{const events=replayEvents([{triggered_at:'bad',rule_name:'ignored'},{triggered_at:start,rule_name:'Rule',severity:'warning',points:-2,phase:'climb'}],[{timestamp_utc:'2026-12-07T10:00:01Z',label:'Gear',value:'Up'}]);assert.equal(events.length,2);assert.equal(events[0].kind,'rule');assert.equal(events[1].detail,'Up');assert.equal(replayIndex([],0),0);});

test('corrupt samples and invalid absolute times cannot crash replay formatting',()=>{
 const recording={departure:segment([null,row({t_ms:1e20}),row({t_ms:0,lat:0,lon:0})]),approach_landing:segment([])};
 const points=replayPoints(recording);assert.equal(points.length,1);assert.equal(points[0].lat,0);
});

test('rule metric plot retains original threshold, dense sample precedence and missing values',()=>{
 const event={triggered_at:new Date(origin+5000).toISOString(),evidence:{condition:{all:[{metric:'abs_bank_deg',op:'gt',value:30}]}}};
 const recording={whole_flight:segment([row({t_ms:0,bank:-5}),row({t_ms:5000,bank:-35}),row({t_ms:10000})]),departure:segment([row({t_ms:5000,bank:-36})])};
 const plot=ruleReplaySeries(recording,event);assert.equal(plot.threshold,30);assert.equal(plot.metric,'abs_bank_deg');assert.deepEqual(plot.points.map(p=>p.value),[5,36,null]);assert.equal(ruleReplaySeries(recording,{triggered_at:start}),null);assert.equal(ruleReplaySeries(null,event),null);
});
