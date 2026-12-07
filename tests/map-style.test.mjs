import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import {validateStyleMin} from "@maplibre/maplibre-gl-style-spec";

const source = await readFile(new URL("../src/components/mapStyle.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { quietBasemapStyle, buildAviationStyle, aviationColors, OPEN_MAP_STYLE } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

const style = {
  version: 8, sprite: "https://example.test/sprites", glyphs: "https://example.test/fonts/{fontstack}/{range}.pbf",
  sources: { map: { type: "vector", url: "https://tiles.example.test/metadata", attribution: "Provider and OSM" }, unused: { type: "raster", tiles: [] } },
  layers: [
    { id: "background", type: "background", paint: { "background-color": "white" } },
    { id: "water", type: "fill", source: "map", "source-layer": "water", filter: ["==", "$type", "Polygon"] },
    { id: "waterway", type: "line", source: "map", "source-layer": "waterway" },
    { id: "boundary_2", type: "line", source: "map", "source-layer": "boundary", filter: ["==", "admin_level", 2] },
    { id: "aeroway-area", type: "fill", source: "map", "source-layer": "aeroway" },
    { id: "aeroway-runway", type: "line", source: "map", "source-layer": "aeroway", paint: { "line-width": 4 } },
    { id: "aeroway-taxiway", type: "line", source: "map", "source-layer": "aeroway", paint: { "line-width": 1 } },
    { id: "road", type: "line", source: "map", "source-layer": "transportation" },
    { id: "city", type: "symbol", source: "map", "source-layer": "place" },
    { id: "building", type: "fill", source: "map", "source-layer": "building" },
  ],
};
test("clean vector default does not depend on a CARTO key or an OSM raster fallback", () => {
  for(const dark of [false,true]) {
    const result=buildAviationStyle(dark,null);
    assert.equal(result.version,8);
    assert.equal(result.sources.openmaptiles.url,'https://tiles.openfreemap.org/planet');
    assert.equal(result.layers[0].paint['background-color'],aviationColors(dark).land);
    assert.ok(!result.sprite && !result.glyphs);
    assert.deepEqual(validateStyleMin(result),[]);
  }
  assert.match(OPEN_MAP_STYLE, /^https:\/\/tiles\.openfreemap\.org\//);
});
test("both themes remove clutter while retaining geographic filters, metadata and airport context", () => {
  const original = JSON.stringify(style);
  for (const dark of [false, true]) {
    const result = quietBasemapStyle(style, dark), c = aviationColors(dark);
    assert.deepEqual(result.layers.map(layer => layer.id), ["background", "water", "waterway", "boundary_2", "aeroway-area", "aeroway-runway", "aeroway-taxiway"]);
    assert.equal(result.layers[0].paint["background-color"], c.land);
    assert.equal(result.layers[1].paint["fill-color"], c.water);
    assert.deepEqual(result.layers[1].filter, style.layers[1].filter);
    assert.equal(result.sources.map.attribution, "Provider and OSM");
    assert.equal(result.layers[5].paint["line-width"], 4);
    assert.equal(result.sources.unused, undefined);
    assert.equal(result.sprite, undefined);
    assert.equal(result.glyphs, undefined);
  }
  assert.equal(JSON.stringify(style), original);
  assert.notDeepEqual(aviationColors(true), aviationColors(false));
});
test("configured PMTiles keep their own source and receive distinct land and water colors", () => {
  for (const dark of [false, true]) {
    const result = buildAviationStyle(dark, "https://example.test/planet.pmtiles");
    assert.equal(result.sources.basemap.url, "pmtiles://https://example.test/planet.pmtiles");
    assert.equal(result.layers[1].paint["fill-color"], aviationColors(dark).land);
    assert.equal(result.layers[2].paint["fill-color"], aviationColors(dark).water);
  }
});
