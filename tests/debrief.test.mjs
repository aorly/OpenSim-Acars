import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import ts from "typescript";
async function url(file,imports={}){
 let src=await readFile(new URL("../src/services/"+file+".ts",import.meta.url),"utf8");
 for(const [k,v] of Object.entries(imports))src=src.replace('"./'+k+'"','"'+v+'"');
 return "data:text/javascript;base64,"+Buffer.from(ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString("base64");
}
const {alignment,attempts,transition,burn,samples,configuration}=await import(await url("debrief",{approach:await url("approach")}));
const start=Date.UTC(2026,1,1);
const row=(ms,ground=0,fuel=1000)=>[ms,40.002,-7.99995,400,130,131,0,0,0,0,1,ground,0,0,fuel,0,0,0,0,10,1];
const seg=(...samples)=>({samples,started_at:new Date(start).toISOString()});
const recording={approach_landing:seg(row(0),row(250),row(500),row(3000),row(3250,1,720)),missedAt:[start+250],approachStarts:[start,start+3000],departure:seg(row(0,1),row(250))};
test("go-around climb stays with first attempt",()=>{
 const a=attempts(recording);assert.deepEqual(a.map(s=>[s.missed,s.rows.length]),[[true,3],[false,2]]);
 assert.equal(transition(a[1].rows,1).time,start+3250);
});
test("long gaps alone never imply go-around or a touchdown",()=>{
 const s=seg(row(0),row(32000,1));
 assert.equal(transition(samples(s),1),undefined);
 assert.deepEqual(attempts({approach_landing:s}).map(a=>a.missed),[false,false]);
});
test("airborne fuel uses lift and last landing, suppresses refills",()=>{
 assert.equal(burn(recording),280);
 assert.equal(burn({...recording,unexpected_fuel_added_kg:50}),null);
 assert.equal(burn(null),null);
});
test("runway geometry preserves sign and rejects distant airports",()=>{
 const rows=samples(seg(row(0)));const runway={lat:40,lon:-8,end_lat:40.02,end_lon:-8,ident:"RW01"};
 const [p]=alignment(rows,[runway],"1");assert.ok(p.offset>4&&p.offset<5);assert.ok(p.along>220&&p.along<225);
 assert.equal(alignment([{...rows[0],lat:10}],[runway],"1")[0].offset,null);
 assert.deepEqual(alignment(rows,[runway],"2"),[]);
});
test("reject malformed timestamps and avoid inferring changes across gaps",()=>{
 assert.deepEqual(samples({...seg(row(0)),started_at:"bad"}),[]);
 const rows=samples(seg(row(0),row(250),row(5000)));
 rows[1].gear=0;rows[2].gear=1;
 assert.deepEqual(configuration(rows),[{time:start+250,text:"Gear up"}]);
});
