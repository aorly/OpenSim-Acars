import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const {outputText}=ts.transpileModule(fs.readFileSync(new URL('../src/services/taxiRoute.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {taxiNetwork,suggestTaxi,taxiProgress}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
const line=(name,...coordinates)=>({properties:{name},geometry:{type:'LineString',coordinates}});
const stand=(name,coordinates)=>({properties:{name},geometry:{type:'Point',coordinates}});
const layers={
  stands:[stand('G 12',[0,0]),stand('G 2',[.006,0]),stand('Unnamed stand',[.004,0])],
  runways:[line('2 / 20',[.006,0],[.03,0])],
  taxiways:[line('Parking connector',[0,0],[.001,0]),line('A',[.001,0],[.002,0],[.003,0]),
    line('B',[.003,0],[.006,0]),line('C',[.003,0],[.005,.004],[.006,0])]
};
const net=taxiNetwork({layers});
test('natural gate order and named taxiways only',()=>{
  assert.deepEqual(net.gates,['G 2','G 12']);
  assert.deepEqual(net.taxiways,['A','B','C']);
});
test('stand to selected runway and live reverse use shortest connected taxi paths',()=>{
  const out=suggestTaxi(net,false,'G 12','02',null);
  assert.deepEqual(out.names,['A','B']);assert.equal(out.metres,668);
  const back=suggestTaxi(net,true,'G 12','',[.006,0]);
  assert.deepEqual(back.names,['B','A']);assert.equal(back.metres,out.metres);
  assert.equal(suggestTaxi(net,false,'G 12','02',[.005,0]).metres,111);
});
test('rejects unknown stands, airborne arrival, distant aircraft and disconnected crossings',()=>{
  assert.ok(suggestTaxi(net,true,'G 2','',null).error);
  assert.ok(suggestTaxi(net,true,'G 12','',[5,5]).error);
  assert.ok(suggestTaxi(net,true,'Other','',[0,0]).error);
  const crossing=taxiNetwork({layers:{...layers,taxiways:[...layers.taxiways,line('D',[.0025,-.002],[.0025,.002])]}});
  assert.match(suggestTaxi(crossing,true,'G 2','',[.0025,-.001]).error,/do not connect/);
  const duplicate=taxiNetwork({layers:{...layers,stands:[...layers.stands,stand('G 2',[0,0])]}});
  assert.ok(suggestTaxi(duplicate,true,'G 2','',[.002,0]).error);
});

test('map follows entered taxiways, including a longer connected alternative, in order',()=>{
 const out=suggestTaxi(net,false,'G 12','02',null,'a, c');
 assert.deepEqual(out.names,['A','C']);
 assert.ok(out.coordinates.some(([lon,lat])=>Math.abs(lon-.005)<1e-8 && Math.abs(lat-.004)<1e-8));
 assert.deepEqual(out.coordinates[0],[0,0]);
 assert.equal(suggestTaxi(net,false,'G 12','02',null,'B A').coordinates,undefined);
 assert.equal(suggestTaxi(net,false,'G 12','02',null,'A Z').coordinates,undefined);
 assert.deepEqual(suggestTaxi(net,true,'G 12','',[.006,0],'C A').names,['C','A']);
});

test('taxi progress identifies the current segment and next turn and suppresses ambiguous positions',()=>{
  const path=suggestTaxi(net,false,'G 12','02',null,'A C');
  const progress=taxiProgress(net,path,[.002,0]);
  assert.equal(progress.current,'A');assert.equal(progress.next,'C');assert.equal(progress.turn,'Left');
  assert.equal(taxiProgress(net,path,[.003,0]),null);
  const parallel=taxiNetwork({layers:{...layers,taxiways:[...layers.taxiways,line('D',[.001,.00002],[.003,.00002])]}});
  assert.equal(taxiProgress(parallel,path,[.002,.00001]),null);
  assert.equal(taxiProgress(net,path,[5,5]),null);
});

test('turn and remaining distances follow the taxi path, including bends',()=>{
 const path=suggestTaxi(net,false,'G 12','02',null,'A C');
 const first=taxiProgress(net,path,[.0015,0]),second=taxiProgress(net,path,[.002,0]);
 assert.ok(Math.abs(second.nextM-111)<2);
 assert.ok(second.remainingM>900);
 assert.ok(Math.abs(first.remainingM-second.remainingM-56)<2);
 assert.equal(taxiProgress(net,path,[NaN,0]),null);
 assert.equal(taxiProgress(net,{...path,segments:['A']},[.002,0]),null);
});
