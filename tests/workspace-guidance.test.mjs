import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import ts from "typescript";
const source=await readFile(new URL("../src/services/workspaceGuidance.ts",import.meta.url),"utf8");
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {phaseWorkspace,contactAge,validPosition,nearAirport,nearestSurfaceAirport}=await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
test("phase guidance follows departure, arrival setup and parking without treating stale phase as active",()=>{
 assert.equal(phaseWorkspace("shutdown",false).target,"ground-departure");
 for(const phase of ["boarding","pushback","taxi_out"])assert.equal(phaseWorkspace(phase,true).target,"ground-departure");
 for(const phase of ["descent","approach","go_around","landing"])assert.equal(phaseWorkspace(phase,true).target,"approach");
 for(const phase of ["taxi_in","shutdown"])assert.equal(phaseWorkspace(phase,true).target,"ground-arrival");
 assert.equal(phaseWorkspace("cruise",true).target,"briefing");
});
test("contact age rejects missing, invalid and future timestamps",()=>{
 const now=100000;
 for(const value of [null,NaN,Infinity,110000])assert.equal(contactAge(value,now),"Not received");
 assert.equal(contactAge(now,now),"Just now");
 assert.equal(contactAge(now-12000,now),"12s ago");
 assert.equal(contactAge(now-65000,now),"1m ago");
});
test("ground own position requires valid nearby coordinates; dateline is supported",()=>{
 assert.equal(validPosition(null,0),false);
 assert.equal(validPosition(NaN,0),false);
 assert.equal(validPosition(91,0),false);
 assert.equal(nearAirport(51.5,0,{lat:51.5,lon:0}),true);
 assert.equal(nearAirport(52,0,{lat:51.5,lon:0}),false);
 assert.equal(nearAirport(0,0,{lat:null,lon:null}),false);
 assert.equal(nearAirport(0,179.99,{lat:0,lon:-179.99}),true);
});

test("follow resolves the actual airport even outside the loaded dispatch",()=>{
 const route=[{icao:"LEBL",lat:41.30,lon:2.08},{icao:"LPPR",lat:41.245,lon:-8.679}];
 const sim=[{ident:"LPPT",lat:38.774,lon:-9.134}];
 assert.equal(nearestSurfaceAirport(38.77,-9.13,sim,route),"LPPT");
 assert.equal(nearestSurfaceAirport(41.237,-8.67,sim,route),"LPPR");
 assert.equal(nearestSurfaceAirport(40,-8,sim,route),null);
});
