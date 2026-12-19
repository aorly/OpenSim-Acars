import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const {outputText}=ts.transpileModule(fs.readFileSync(new URL('../src/services/checklists.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {resolveChecklist,chooseChecklist,checklistReading,checklistStatus,checklistScope}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const root=new URL('../src/data/checklists/',import.meta.url);
const load=folder=>fs.readdirSync(new URL(folder,root)).filter(f=>f.endsWith('.json')).map(f=>JSON.parse(fs.readFileSync(new URL(folder+'/'+f,root),'utf8')));
const templates=load('templates'),definitions=load('aircraft'),catalog=definitions.map(d=>resolveChecklist(d,templates));
const get=code=>catalog.find(c=>c.icao===code),item=(code,group,id)=>get(code).groups.find(g=>g.id===group).items.find(i=>i.id===id);
test('all aircraft JSON resolves to validated groups without duplicate IDs or lost overrides',()=>{
 assert.ok(catalog.length>=60);assert.equal(new Set(catalog.map(c=>c.id)).size,catalog.length);assert.equal(new Set(catalog.map(c=>c.icao)).size,catalog.length);
 for(const c of catalog){assert.equal(c.groups.length,8);for(const g of c.groups)assert.ok(g.items.length>=3);}
 assert.throws(()=>resolveChecklist({...definitions[0],template:'missing'},templates),/Invalid/);
 assert.throws(()=>resolveChecklist({...definitions[0],overrides:{'unknown.step':{id:'step',label:'x',expected:'x'}}},templates),/no matching/);
 const t=structuredClone(templates),target=t.find(t=>t.id===definitions[0].template);target.groups[0].items[0].condition={metric:'is_paused',op:'eq',value:false};assert.throws(()=>resolveChecklist(definitions[0],t),/Invalid/);
});
test('detected aircraft overrides a different dispatch type; unknown and ambiguous titles do not invent a match',()=>{
 assert.equal(chooseChecklist(catalog,'Fenix A320 CFM','B738',true).checklist.icao,'A320');
 assert.equal(chooseChecklist(catalog,'PMDG 737-800','A320',true).checklist.icao,'B738');
 assert.equal(chooseChecklist(catalog,'FlyByWire A320neo','A320',true).checklist.icao,'A20N');
 assert.equal(chooseChecklist(catalog,'iniBuilds A350-900','A320',true).checklist.icao,'A359');
 assert.equal(chooseChecklist(catalog,'A320 A321','A320',true).checklist.id,'generic');
 assert.equal(chooseChecklist(catalog,'Fenix A320','B738',false).checklist.icao,'B738');
 assert.equal(chooseChecklist(catalog,'Unrecognized add-on','ZZZX',true).checklist.id,'generic');
 assert.match(chooseChecklist(catalog,'Unrecognized add-on','B738',true).source,/verify/);
});
test('piston, turboprop, classic and modern jets have distinct flows without Airbus assumptions',()=>{
 for(const code of ['PA24','LEG2','C172','P28A','P28R','TBM9'])assert.ok(!JSON.stringify(get(code)).match(/ADIRS|ECAM|Autobrake|autobrake|CONF 3|APU/));
 assert.equal(item('A320','preflight','status').label,'ECAM status');assert.match(item('BCS3','preflight','status').label,/EICAS/);
 assert.match(item('B738','before_takeoff','recall').label,/Recall/);assert.match(item('B744','before_taxi','engines').label,/four/);assert.match(item('MD11','before_taxi','engines').label,/three/);
 assert.equal(item('C172','approach','gear'),undefined);assert.equal(item('PA24','approach','gear').condition.metric,'gear_down');
 assert.equal(item('A320','approach','gear').label,'Gear handle');assert.equal(item('A320','approach','gear_indications').condition,undefined);assert.equal(item('A320','before_taxi','takeoff_flaps').condition,undefined);assert.equal(item('A320','approach','landing_config').condition,undefined);
});
test('missing, disconnected, wrong-type or explicitly unavailable data never verifies OFF',()=>{
 const step=item('A320','after_landing','landing_lights'),sim={connected:true,landing_lights_on:false};
 assert.equal(checklistReading(step,sim),true);assert.equal(checklistReading(step,{...sim,landing_lights_on:true}),false);
 for(const s of [{...sim,connected:false},{connected:true},{...sim,landing_lights_on:0},{...sim,metric_availability:{landing_lights_on:false}}])assert.equal(checklistReading(step,s),null);
 assert.equal(checklistReading(step,{...sim,connected:false},true),true);assert.equal(checklistReading(item('A320','before_taxi','takeoff_flaps'),sim),null);
});
test('manual checks are isolated by flight, reservation, registration, checklist, live title and simulator',()=>{
 const args=['flight-a',1,'CS-AAA','a320','Fenix A320','msfs'],scope=checklistScope(...args);
 for(let i=0;i<args.length;i++){const changed=[...args];changed[i]=i===1?2:args[i]+'-other';assert.notEqual(checklistScope(...changed),scope);}
});

test('manual checks do not mask a live mismatch and can return to automatic',()=>{
 assert.deepEqual(checklistStatus(false,true),{conflict:true,done:false});
 assert.equal(checklistStatus(null,true).done,true);
 assert.equal(checklistStatus(null).done,false);
 assert.equal(checklistStatus(true,false).done,false);
 assert.equal(checklistStatus(true).done,true);
});
