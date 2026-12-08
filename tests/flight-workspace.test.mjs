import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import ts from 'typescript';
const {outputText}=ts.transpileModule(fs.readFileSync(new URL('../src/services/flightWorkspace.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});const {autoSaveClearance,clearanceState,planSuggestions,runwayId,clearanceStage,clearanceScope,accountScope,flightScope,checklistSelection,checklistManual,checklistDefinition,emptyClearance,validateClearance,savedClearance,clearanceComparison,writeRecord}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const storage=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};};
const c={groups:[{id:'preflight',items:[{id:'brake',label:'Brake',expected:'SET'}]}]};
test('pilot, airline, demo and reservation identities isolate local workspace state',()=>{const a=accountScope('https://airline.test/api/v1/acars',5),b=accountScope('https://airline.test/api/v1/acars',6),d={flight_id:'flight',bid_id:1,aircraft:{registration:'TAIL'}};assert.notEqual(a,b);assert.notEqual(a,accountScope('https://other.test/api/v1/acars',5));assert.notEqual(a,accountScope('https://airline.test/api/v1/acars',5,true));assert.notEqual(flightScope(a,d),flightScope(a,{...d,bid_id:2}));});
test('checklist manual confirmations and selected phase survive a new reader; auto readings are not saved',()=>{const s=storage(),key='flight',scope='aircraft';writeRecord(s,'opensim_checklist_selection_v1:'+key,{version:1,type:'a320',phase:'before_start'});writeRecord(s,'opensim_checklist_manual_v1:'+key+':'+scope,{version:1,definition:checklistDefinition(c),items:{'preflight.brake':true,'preflight.injected':true}});assert.deepEqual(checklistSelection(s,key),{type:'a320',phase:'before_start'});assert.deepEqual(checklistManual(s,key,scope,c),{'preflight.brake':true});assert.deepEqual(checklistManual(s,'other',scope,c),{});const updated=structuredClone(c);updated.groups[0].items[0].expected='RELEASED';assert.deepEqual(checklistManual(s,key,scope,updated),{});});
test('storage failures propagate instead of falsely claiming success or clearing credentials',()=>{const s=storage();s.setItem('credentials','preserve');assert.throws(()=>writeRecord({getItem:s.getItem,setItem:()=>{throw new Error('full');}},'flight',{value:true}),/full/);assert.equal(s.getItem('credentials'),'preserve');assert.throws(()=>writeRecord(s,'',{value:true}),/Select/);});
test('clearance rejects malformed octal, out-of-range values and unsupported frequency precision',()=>{assert.equal(Object.keys(validateClearance({...emptyClearance,altitude:'350',altitudeUnit:'FL',heading:'360',speed:'250',squawk:'0123',frequency:'118.005',runway:'27L'})).length,0);for(const [key,value] of [['altitude','70000'],['heading','361'],['speed','999'],['squawk','1289'],['frequency','118.1234'],['frequency','118x'],['runway','99']])assert.ok(validateClearance({...emptyClearance,[key]:value})[key]);});
test('magnetic heading wraps correctly, FL requires STD, and unknown readings never match',()=>{const clearance={...emptyClearance,altitude:'350',altitudeUnit:'FL',heading:'001',speed:'250',squawk:'0123',frequency:'118.005'},sim={connected:true,heading_true:100,heading_magnetic:359,altitude_indicated_ft:35000,baro_std:true,ias_kt:250,squawk:'0123',com1_mhz:118.005};const rows=clearanceComparison(clearance,sim);assert.equal(rows.length,5);assert.ok(rows.every(r=>r.matching===true));assert.equal(clearanceComparison(clearance,{...sim,baro_std:false})[0].matching,null);assert.ok(clearanceComparison(clearance,{...sim,connected:false}).every(r=>r.matching===null));assert.equal(clearanceComparison(clearance,{...sim,heading_magnetic:null})[1].matching,null);assert.equal(clearanceComparison(clearance,{...sim,metric_availability:{ias_kt:false}})[2].matching,null);});
test('saved clearance is scoped, versioned and restored without adding unknown fields',()=>{const s=storage();writeRecord(s,'opensim_clearance_v1:flight',{version:1,value:{...emptyClearance,squawk:'1234',apiKey:'DO NOT COPY'}});assert.equal(savedClearance(s,'flight').squawk,'1234');assert.ok(!JSON.stringify(savedClearance(s,'flight')).includes('DO NOT COPY'));assert.deepEqual(savedClearance(s,'other'),emptyClearance);});

test('clearance follows the flight including a missed approach and return',()=>{
 const phases=['boarding','pushback','taxi_out','takeoff','climb','cruise','descent','approach','go_around','approach','landing','taxi_in','shutdown'];
 assert.deepEqual(phases.map(clearanceStage),['departure','taxiOut','taxiOut','departure','enroute','enroute','arrival','arrival','missed','arrival','arrival','taxiIn','taxiIn']);
});
test('phase notes, departure and arrival runways and original notes stay separate',()=>{
 const s=storage();
 for(const [stage,runway] of [['legacy','01'],['departure','02'],['arrival','03']]){
   const key=clearanceScope('flight',stage);
   writeRecord(s,'opensim_clearance_v1:'+key,{version:1,value:{...emptyClearance,runway,instruction:stage}});
 }
 assert.equal(savedClearance(s,'flight').runway,'01');
 assert.equal(savedClearance(s,clearanceScope('flight','departure')).runway,'02');
 assert.equal(savedClearance(s,clearanceScope('flight','arrival')).instruction,'arrival');
 assert.deepEqual(savedClearance(s,clearanceScope('flight','missed')),emptyClearance);
});

test('plan suggestions protect manual inputs and separate cruise from initial climb',()=>{
 const plan={sid:'TEST1',star:'TEST2',departure_rwy:'RWY 2',arrival_rwy:'17R',cruise_fl:340};
 assert.deepEqual(planSuggestions('departure',plan,emptyClearance),{instruction:'TEST1',runway:'02'});
 assert.deepEqual(planSuggestions('arrival',plan,{...emptyClearance,runway:'35'}),{});
 assert.deepEqual(planSuggestions('arrival',plan,{...emptyClearance,instruction:'MANUAL'}),{runway:'17R'});
 assert.deepEqual(planSuggestions('enroute',plan,emptyClearance),{altitude:'340',altitudeUnit:'FL'});
 assert.deepEqual(planSuggestions('enroute',plan,{...emptyClearance,altitude:'9000'}),{});
 assert.deepEqual(planSuggestions('missed',plan,emptyClearance),{});
 assert.equal(runwayId('RW9l'),'09L');
 assert.equal(runwayId('DEMO'),'');
});
test('direct and approach are retained as pilot notes',()=>{
 const s=storage();
 writeRecord(s,'opensim_clearance_v1:a',{version:1,value:{approach:'ILS I02',direct:'TEST'}});
 assert.equal(savedClearance(s,'a').direct,'TEST');
 assert.equal(savedClearance(s,'a').approach,'ILS I02');
});

test('ATC autosaves per stage and restores incomplete edits without replacing valid targets',()=>{
 const s=storage(),key='flight:taxiOut';
 const a=autoSaveClearance(s,key,emptyClearance,{...emptyClearance,runway:'27l',instruction:'A B',taxiOrigin:'stand'});
 assert.equal(savedClearance(s,key).runway,'27L');
 autoSaveClearance(s,key,a.value,{...a.value,runway:'0'});
 assert.equal(clearanceState(s,key).draft.runway,'0');
 assert.equal(savedClearance(s,key).runway,'27L');
 assert.equal(savedClearance(s,key).taxiOrigin,'stand');
 assert.equal(savedClearance(s,'flight:taxiIn').instruction,'');
 autoSaveClearance(s,key,a.value,emptyClearance);
 assert.equal(clearanceState(s,key).draft.instruction,'');
 assert.equal(savedClearance(s,key).taxiOrigin,'');
});
