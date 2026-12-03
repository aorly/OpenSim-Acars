import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
const source = await readFile(new URL("../src/services/metarService.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { decodeMetar } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

test("absent weather does not become clear or VFR", () => {
  for (const raw of ["", "No METAR reported", "LPPT 021630Z Q1027"]) {
    const result = decodeMetar(raw);
    assert.equal(result.flightCategory, "UNK");
    assert.equal(result.clouds, "Not reported");
    assert.equal(result.wind, "Not reported");
  }
});
test("mixed and fractional statute-mile visibility is parsed correctly", () => {
  assert.equal(decodeMetar("KJFK 021630Z 03010KT 1 1/2SM OVC040 03/01 A3000").flightCategory, "IFR");
  assert.equal(decodeMetar("KJFK 021630Z 03010KT 3/4SM OVC040 03/01 A3000").flightCategory, "LIFR");
  assert.equal(decodeMetar("KJFK 021630Z 03010KT M1/4SM OVC040 03/01 A3000").flightCategory, "LIFR");
  assert.equal(decodeMetar("KJFK 021630Z 03010KT P6SM CLR 03/01 A3000").flightCategory, "VFR");
});
test("ceiling and CAVOK observations retain their recorded meaning", () => {
  assert.equal(decodeMetar("LPPT 021630Z 05005KT CAVOK 15/10 Q1027").flightCategory, "VFR");
  assert.equal(decodeMetar("LPPR 021630Z 05005KT 9999 BKN004 15/10 Q1027").flightCategory, "LIFR");
  assert.equal(decodeMetar("LPPR 021630Z 05005KT 9999 BKN009 15/10 Q1027").flightCategory, "IFR");
  assert.equal(decodeMetar("LPPR 021630Z 05005KT 9999 BKN020 15/10 Q1027").flightCategory, "MVFR");
});
test("wind units and missing sky information are not invented", () => {
  const result = decodeMetar("UUEE 021630Z 04006G12MPS 9999 M03/M05 Q1020");
  assert.match(result.wind, /6 mps/);
  assert.match(result.wind, /gust 12/);
  assert.equal(result.flightCategory, "UNK");
  assert.equal(result.qnh, "1020 hPa");
});
