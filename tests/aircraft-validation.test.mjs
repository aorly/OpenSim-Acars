import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/engine/aircraftValidation.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {aircraftValidationScope,readAircraftValidation}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const scope=aircraftValidationScope('0.2.5','MSFS2024','fenix_a320','Fenix A320');
function record(){return {schema:1,scope,savedAt:'2026-12-03T12:00:00Z',observations:{'feature:LandingLights':{result:'match',value:false,source:'Aircraft variable',observedAt:'2026-12-03T11:59:00Z'}}};}
test('local cockpit checks retain measured OFF and never become a flight-test certification',()=>{
 const clean=readAircraftValidation(JSON.stringify(record()),scope);assert.equal(clean.observations['feature:LandingLights'].value,false);assert.equal(clean.flightTested,undefined);
});
test('local checks do not transfer across aircraft, simulator, profile or app version',()=>{
 for(const args of [['0.2.6','MSFS2024','fenix_a320','Fenix A320'],['0.2.5','XPlane','fenix_a320','Fenix A320'],['0.2.5','MSFS2024','pmdg_737_msfs','Fenix A320'],['0.2.5','MSFS2024','fenix_a320','Fenix A321']])assert.equal(readAircraftValidation(JSON.stringify(record()),aircraftValidationScope(...args)),null);
});
test('malformed, unsupported and oversized saved observations are ignored',()=>{
 for(const raw of [null,'{bad','x'.repeat(50001),JSON.stringify({...record(),schema:2}),JSON.stringify({...record(),savedAt:'invalid'}),JSON.stringify({...record(),observations:{x:{result:'match',value:null,source:'Simulator',observedAt:'2026-12-03T12:00:00Z'}}})])assert.equal(readAircraftValidation(raw,scope),null);
});
