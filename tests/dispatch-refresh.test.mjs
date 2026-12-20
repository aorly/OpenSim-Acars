import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import ts from 'typescript';
const {outputText}=ts.transpileModule(fs.readFileSync(new URL('../src/services/dispatchRefresh.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});const {needsBriefingRefresh,refreshFlightDispatch}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const current={flight_id:'flight',bid_id:64,callsign:'TRACKED',aircraft:{id:20},departure:{icao:'ENZV'},arrival:{icao:'EGNX'},alternate_icao:null,simbrief:{ofp_id:null,route:null,ofp_text:null,loadsheet:null,waypoints:[]}};
const full={...current,callsign:'NEW-CALLSIGN',simbrief:{ofp_id:'ofp-1',route:'SAVED ROUTE',ofp_text:'Complete original document',loadsheet:{pax_count:123},waypoints:[{ident:'FIX'}]}};
test('late generated SimBrief plan hydrates the same active flight without replacing tracking identity',()=>{assert.equal(needsBriefingRefresh(current),true);const merged=refreshFlightDispatch(current,full,true);assert.equal(needsBriefingRefresh(merged),false);assert.equal(merged.callsign,'TRACKED');assert.equal(merged.simbrief.ofp_text,'Complete original document');assert.equal(current.simbrief.ofp_id,null);});
test('active recording rejects other bid, route, aircraft and replacement OFPs',()=>{for(const other of [{...full,bid_id:65},{...full,flight_id:'another'},{...full,aircraft:{id:21}},{...full,arrival:{icao:'LPPT'}},null])assert.equal(refreshFlightDispatch(current,other,true),current);const selected={...full,simbrief:{...full.simbrief,ofp_id:'selected'}};assert.equal(refreshFlightDispatch(selected,full,true),selected);});
test('same saved OFP fills only missing fields; transient empty responses retain a usable plan',()=>{const partial={...full,simbrief:{...full.simbrief,ofp_text:null,route:'KEEP'}};const merged=refreshFlightDispatch(partial,full,true);assert.equal(merged.simbrief.route,'KEEP');assert.equal(merged.simbrief.ofp_text,full.simbrief.ofp_text);assert.equal(refreshFlightDispatch(full,current,false).simbrief,full.simbrief);assert.equal(refreshFlightDispatch(null,full,false),full);});

test('changing aircraft while idle never carries over the previous tail briefing',()=>{const newTail={...current,aircraft:{id:99}};assert.equal(refreshFlightDispatch(full,newTail,false),newTail);assert.equal(refreshFlightDispatch(full,newTail,false).simbrief.ofp_id,null);});

test("active cabin layout backfills once for the exact aircraft even without SimBrief",()=>{
 const cabin_layout={source:"subfleet",cargo_only:false,classes:[{name:"Economy",seats:135}]};
 const incoming={...current,aircraft:{id:20,cabin_layout}};
 assert.equal(refreshFlightDispatch(current,{...incoming,aircraft:{id:21,cabin_layout}},true),current);
 const updated=refreshFlightDispatch(current,incoming,true);
 assert.equal(updated.aircraft.cabin_layout,cabin_layout);
 assert.equal(refreshFlightDispatch(updated,current,true).aircraft.cabin_layout,cabin_layout);
});
