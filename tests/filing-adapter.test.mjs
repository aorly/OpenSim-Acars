import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const read = path => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const {version} = JSON.parse(read("../package.json"));
const source = read("../src/services/acarsApi.ts").replace(
  'import { version as clientVersion } from "../../package.json";',
  "const clientVersion = " + JSON.stringify(version) + ";"
);
const compiled = ts.transpileModule(source, {compilerOptions: {
  module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022
}}).outputText;
const {JgoApiAdapter, DemoApiAdapter} = await import("data:text/javascript;base64," + Buffer.from(compiled).toString("base64"));

test("standard filing requires matching report and filed state, with no fabricated score or traces", async t => {
  const root = "https://airline.test/api";
  const api = new JgoApiAdapter(root + "/v1/acars", "mock");
  let filed = {id:"r1", state:1};
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url === root + "/v1/acars/bootstrap") {
      assert.equal(init.headers["X-ACARS-Version"], version);
      return Response.json({}, {status:404});
    }
    if (url === root + "/user") return Response.json({data:{id:4,name:"Test"}});
    assert.equal(url, root + "/pireps/r1/file");
    assert.equal(init.method, "POST");
    assert.equal(JSON.parse(init.body).flight_time, 20);
    return Response.json({data:filed});
  });
  const bootstrap = await api.bootstrap();
  assert.equal(bootstrap.pilot.id, 4);
  assert.equal(api.supportsSafeRetry, false);
  const finish = () => api.finishFlight("r1", {summary:{flight_time_sec:1200}});
  const receipt = await finish();
  assert.equal(receipt.summary_only, true);
  assert.equal(receipt.trace_stored, false);
  assert.equal(receipt.score, null);
  assert.equal(receipt.debrief_url, "https://airline.test/pireps/r1");
  for (filed of [{id:"other",state:2},{id:"r1",state:0},null])
    await assert.rejects(finish(), /did not confirm/);
});

test("demo flights cannot reuse a previous filing receipt", async () => {
  const api = new DemoApiAdapter();
  assert.notEqual((await api.startFlight()).pirep_id, (await api.startFlight()).pirep_id);
});

test("quick planning stays on the configured airline, with credentials confined to API requests", async t => {
  const root = "https://airline.test/portal/api/v1/acars";
  const api = new JgoApiAdapter(root, "fixture-secret");
  const ticket = "d".repeat(64);
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, JSON.parse(init.body)]);
    assert.equal(init.method, "POST");
    assert.equal(init.headers["X-API-Key"], "fixture-secret");
    return Response.json(url.endsWith("/plan") ? {ticket} : {state:"saved"});
  });
  assert.equal((await api.planStart("flight1", 50)).ticket, ticket);
  assert.equal(api.planningUrl(ticket), root + "/planning#" + ticket);
  assert.throws(() => api.planningUrl("https://elsewhere.test/"));
  assert.throws(() => new JgoApiAdapter("http://airline.test/api","mock").planningUrl(ticket));
  assert.equal((await api.planStatus(ticket)).state, "saved");
  assert.deepEqual(calls, [
    [root + "/booking/plan", {flight_id:"flight1",aircraft_id:50}],
    [root + "/booking/plan-status",{ticket}]
  ]);
});

test("Native editor keeps draft and edits on the authenticated airline endpoint",async t=>{
  const api=new JgoApiAdapter("https://airline.test/api","fixture-secret");
  const ticket="a".repeat(64);
  const edits={route:"DCT",altn:"LPPT",origrwy:"09L",destrwy:null,fl:340,addedfuel:20};
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    assert.ok(url.endsWith("/booking/plan"));
    assert.equal(init.headers["X-API-Key"],"fixture-secret");
    const body=JSON.parse(init.body);
    if(body.editor){
      assert.deepEqual(body,{flight_id:"flight1",aircraft_id:50,editor:true});
      return Response.json({ticket,draft:{orig:"LPPR"}});
    }
    assert.deepEqual(body,{ticket,...edits});
    return Response.json({prepared:true});
  });
  assert.equal((await api.planDraft("flight1",50)).draft.orig,"LPPR");
  assert.ok((await api.planApply(ticket,edits)).prepared);
});

test("resume only missing telemetry sections and wait for the filing receipt",async t=>{
  const api=new JgoApiAdapter("https://airline.test/api/v1/acars","fixture");
  const parts={},uploads=[],steps=[];
  const payload={phase_traces:{recording_schema:2,whole_flight:{samples:[[10]]},departure:{samples:[[1]]}}};
  let offline=true;
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    const body=JSON.parse(init.body);
    if(url.endsWith("/recordings")){
      if(!body.name)return Response.json({parts});
      uploads.push(body.name);
      if(offline&&body.name==="whole_flight")return Response.json({}, {status:503});
      parts[body.name]=body.digest;
      return Response.json({digest:body.digest});
    }
    assert.ok(url.endsWith("/finish"));
    assert.deepEqual(body.staged_parts,parts);
    assert.deepEqual(body.phase_traces,{recording_schema:2});
    return Response.json({trace_stored:true,recording_counts:{whole_flight:1,departure:1}});
  });
  const send=()=>api.finishFlight("demo",payload,x=>steps.push(x));
  await assert.rejects(send(),/503/);
  assert.equal(steps.at(-1),"Retry needed · whole flight");
  offline=false;
  assert.ok((await send()).trace_stored);
  assert.deepEqual(uploads,["departure","whole_flight","whole_flight"]);
  assert.ok(payload.phase_traces.departure);
});
test("older modules receive the intact recording when staging is unavailable",async t=>{
  const api=new JgoApiAdapter("https://airline.test/api/v1/acars","fixture");
  const payload={phase_traces:{whole_flight:{samples:[[10]]}}};
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    if(url.endsWith("/recordings"))return Response.json({}, {status:404});
    assert.deepEqual(JSON.parse(init.body),payload);
    return Response.json({trace_stored:true});
  });
  assert.ok((await api.finishFlight("demo",payload)).trace_stored);
});
