import type { LayerSpecification, StyleSpecification } from "maplibre-gl";

export const OPEN_MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

export function aviationColors(dark: boolean) {
  return dark ? {
    land: "#1b2736", water: "#0c1421", border: "#39495d", airport: "#25354a",
    runway: "#8193aa", route: "#bcaaff", track: "#9ad76d", waypoint: "#ff8299",
  } : {
    land: "#f2f4f8", water: "#dce6ee", border: "#b7c3d2", airport: "#e2e8f0",
    runway: "#6e8098", route: "#5732bd", track: "#397624", waypoint: "#b32343",
  };
}

/** Preserve the provider's source metadata and geometry filters, without street/POI labels. */
export function quietBasemapStyle(style: StyleSpecification, dark: boolean): StyleSpecification {
  const c = aviationColors(dark);
  const layers: LayerSpecification[] = [];
  for (const layer of style.layers) {
    if (layer.type === "background") {
      layers.push({ ...layer, paint: { "background-color": c.land } });
    } else if (layer.type === "fill" && layer["source-layer"] === "water") {
      layers.push({ ...layer, paint: { "fill-color": c.water, "fill-opacity": 1 } });
    } else if (layer.type === "line" && layer["source-layer"] === "waterway") {
      layers.push({ ...layer, minzoom: 9, paint: { "line-color": c.water, "line-width": 1 } });
    } else if (layer.type === "line" && layer.id === "boundary_2") {
      layers.push({ ...layer, paint: { "line-color": c.border, "line-width": 0.8, "line-opacity": 0.7 } });
    } else if (layer.type === "fill" && layer["source-layer"] === "aeroway") {
      layers.push({ ...layer, minzoom: 10, paint: { "fill-color": c.airport, "fill-opacity": 1 } });
    } else if (layer.type === "line" && ["aeroway-runway", "aeroway-taxiway"].includes(layer.id)) {
      layers.push({ ...layer, minzoom: 11, paint: { ...layer.paint, "line-color": c.runway, "line-opacity": 0.65 } });
    }
  }
  const used = new Set(layers.flatMap(layer => "source" in layer && typeof layer.source === "string" ? [layer.source] : []));
  const { sprite: _sprite, glyphs: _glyphs, ...base } = style;
  return { ...base, name: `OpenSim quiet ${dark ? "dark" : "light"}`, sources: Object.fromEntries(Object.entries(style.sources).filter(([id]) => used.has(id))), layers };
}

export function buildAviationStyle(dark: boolean, pmtilesUrl: string | null): StyleSpecification | string {
  if (!pmtilesUrl) return OPEN_MAP_STYLE;
  const c = aviationColors(dark);
  return {
    version: 8,
    sources: { basemap: { type: "vector", url: `pmtiles://${pmtilesUrl}` } },
    layers: [
      { id: "background", type: "background", paint: { "background-color": c.water } },
      { id: "land-fill", type: "fill", source: "basemap", "source-layer": "earth", paint: { "fill-color": c.land } },
      { id: "water-fill", type: "fill", source: "basemap", "source-layer": "water", paint: { "fill-color": c.water } },
    ],
  };
}
