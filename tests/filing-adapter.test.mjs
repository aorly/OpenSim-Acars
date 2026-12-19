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
