import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const {outputText}=ts.transpileModule(fs.readFileSync(new URL('../src/services/windBarbs.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {windGrid,barbParts,windBarbSvg,fetchWindField}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
test('standard 5/10/50 kt encoding, calm threshold and hemisphere feathers',()=>{
 assert.equal(barbParts(2.4).calm,true);assert.equal(barbParts(2.5).half,true);
 assert.deepEqual(barbParts(65),{calm:false,flags:1,full:1,half:true});
 assert.equal(barbParts(98).flags,2);assert.match(windBarbSvg(0),/<circle/);
 assert.match(windBarbSvg(10),/l13 6/);assert.match(windBarbSvg(10,true),/l-13 6/);
 for(let speed=5;speed<=300;speed+=5)assert.ok(!windBarbSvg(speed).includes('NaN'));
});
test('map grid is bounded to 25 samples and wraps dateline locally',()=>{
 const grid=windGrid(170,-10,-170,10);assert.equal(grid.length,25);
 assert.ok(grid.every(([lon,lat])=>Math.abs(lon)>=170&&Math.abs(lon)<=180&&Math.abs(lat)<10));
 assert.throws(()=>windGrid(NaN,0,10,20));
});
const valid=Math.round(Date.now()/3600000)*3600000,grid=windGrid(-10,30,0,45);
function rows(){return grid.map(([longitude,latitude])=>({longitude,latitude,hourly_units:{time:'unixtime',wind_speed_250hPa:'kn',wind_direction_250hPa:'°',surface_pressure:'hPa'},hourly:{time:[valid/1000],wind_speed_250hPa:[65],wind_direction_250hPa:[270],surface_pressure:[1000]}}));}
test('wind grid validates time, units, missing data and below-terrain levels; caches without airline credentials',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url,options)=>{calls++;assert.ok(String(url).startsWith('https://api.open-meteo.com/v1/forecast?'));assert.ok(String(url).includes('models=gfs_global'));assert.equal(options.headers,undefined);const r=rows();r[0].hourly.wind_speed_250hPa[0]=null;r[1].hourly_units.wind_speed_250hPa='km/h';r[2].hourly.surface_pressure[0]=200;r[3].hourly.time[0]+=3600;r[4].hourly.wind_direction_250hPa[0]=361;return {status:200,text:async()=>JSON.stringify(r)};};
 try{const a=await fetchWindField(grid,250,valid),b=await fetchWindField(grid,250,valid);assert.equal(a.points.length,20);assert.equal(a.missing,5);assert.equal(a.valid,valid);assert.equal(a.retrieved,b.retrieved);assert.equal(calls,1);assert.equal(a.points[0].direction,270);}finally{globalThis.fetch=original;}
});
test('HTTP failures remain unavailable and can be retried',async()=>{
 const original=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return {status:429,text:async()=>''};};
 try{await assert.rejects(fetchWindField(grid,250,valid+3600000),/429/);await assert.rejects(fetchWindField(grid,250,valid+3600000),/429/);assert.equal(calls,2);await assert.rejects(fetchWindField(grid,999,valid),/Unsupported/);}finally{globalThis.fetch=original;}
});
