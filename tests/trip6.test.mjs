import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const js=ts.transpileModule(fs.readFileSync(new URL("../src/services/trip6.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {tripStats,mapLegs,suggested,validPhoto}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const a={departure:"AAAA",arrival:"BBBB",minutes:60},b={departure:"BBBB",arrival:"CCCC",minutes:90};
test("trip totals exclude completed sectors and include per-leg buffer",()=>{
 assert.equal(tripStats([a,b],15).minutes,180);
 assert.equal(tripStats([{...a,completed:true},b],15).minutes,105);
});
test("no invented time for unknown durations or silent positioning gaps",()=>{
 const stats=tripStats([a,{...b,departure:"DDDD",minutes:null}],15);
 assert.equal(stats.minutes,null);assert.equal(stats.gaps[0].departure,"DDDD");
});
test("route unwraps the antimeridian and omits invalid airports",()=>{
 const paths=mapLegs([a,b],[{icao:"AAAA",lat:2,lon:179},{icao:"BBBB",lat:3,lon:-179},{icao:"CCCC",lat:null,lon:1}]);
 assert.equal(paths.length,1);assert.equal(paths[0].coords[1][0],181);
});
test("time fit respects station, eligibility and allowance",()=>{
 const leg={...a,aircraft_ids:[1]};
 assert.equal(suggested([{...leg,minutes:61},{...leg,aircraft_ids:[]},{...leg,reason:"blocked"},{...leg,departure:"BBBB"},leg],"AAAA",90,30),leg);
 assert.equal(suggested([leg],"AAAA",89,30),undefined);
});
test("destination credits are restricted to provider images and valid accounts",()=>{
 const photo={author:"Photographer",src:"https://images.unsplash.com/img",user:"test-1"};
 assert.ok(validPhoto(photo));assert.ok(!validPhoto({...photo,user:"../admin"}));assert.ok(!validPhoto({...photo,src:"https://images.unsplash.com.example.org/x"}));
});
