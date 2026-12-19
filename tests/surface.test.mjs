
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../src/services/surface.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {surfaceSummary}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const layout={layers:{stands:[20,15,0].map((radius,i)=>({properties:{radius,name:'S'+i},geometry:{type:'Point',coordinates:[.001*i,0]}}))}};
test('detected traffic, span fit and hold distance use metres and exclude ownship',()=>{
 const {gates,contacts,holdM}=surfaceSummary(layout,[0,0],[[0,0],[.001,0],[NaN,0],[1,1]],36,[0,.0005]);
 assert.deepEqual(gates.map(g=>g.fits),[true,false,null]);
 assert.deepEqual(gates.map(g=>g.busy),[false,true,false]);
 assert.equal(contacts.length,1);assert.equal(holdM,56);
});
test('no span or hold data remains unknown',()=>{
 const result=surfaceSummary(layout,[0,0],[]);
 assert.ok(result.gates.every(g=>g.fits===null));assert.equal(result.holdM,null);
});

test("null coordinates never create a stand, traffic contact or a hold warning",()=>{
 assert.equal(surfaceSummary(layout,[0,0],[[null,.002]],36,[null,0]).contacts.length,0);
 assert.equal(surfaceSummary(layout,[0,0],[],36,[null,0]).holdM,null);
 assert.deepEqual(surfaceSummary(layout,[NaN,0],[],36,[0,0]).gates,[]);
});
