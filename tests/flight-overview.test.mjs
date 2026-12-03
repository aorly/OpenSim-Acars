import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/components/flightOverview.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { overviewContext, metarObservation } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

test("preflight uses departure; airborne and post-landing use destination context", () => {
  assert.equal(overviewContext("cruise", false).airport, "departure");
  assert.equal(overviewContext("taxi_out", true).airport, "departure");
  assert.equal(overviewContext("cruise", true).airport, "arrival");
  assert.match(overviewContext("approach", true).task, /approach/);
  assert.match(overviewContext("shutdown", true).task, /recorded block times/);
});

test("weather freshness uses the observation, not retrieval time", () => {
  const now = Date.parse("2026-12-02T18:00:00Z");
  assert.equal(metarObservation("LPPR 021730Z 26003KT 9999 Q1028", now).stale, false);
  assert.equal(metarObservation("LPPR 021600Z 26003KT 9999 Q1028", now).stale, true);
});

test("observation timestamp crosses month and year boundaries in UTC", () => {
  assert.equal(metarObservation("LPPR 312330Z Q1020", Date.parse("2027-01-01T00:10:00Z")).iso, "2026-12-31T23:30:00.000Z");
  assert.equal(metarObservation("LPPR 302330Z Q1020", Date.parse("2026-12-01T00:10:00Z")).iso, "2026-11-30T23:30:00.000Z");
});

test("missing, invalid or distant observations do not appear fresh", () => {
  const now = Date.parse("2026-12-02T18:00:00Z");
  for (const raw of ["No METAR reported", "LPPR 022560Z Q1020", "LPPR 001600Z Q1020", "LPPR 291600Z Q1020"]) assert.equal(metarObservation(raw, now), null);
});
