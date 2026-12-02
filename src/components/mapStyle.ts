import type { StyleSpecification } from "maplibre-gl";

export function aviationColors(dark: boolean) {
  return dark
    ? {
        land: "#1b2736",
        water: "#0c1421",
        border: "#39495d",
        airport: "#25354a",
        runway: "#8193aa",
        route: "#bcaaff",
        track: "#9ad76d",
        waypoint: "#ff8299",
      }
    : {
        land: "#f2f4f8",
        water: "#dce6ee",
        border: "#b7c3d2",
        airport: "#e2e8f0",
        runway: "#6e8098",
        route: "#5732bd",
        track: "#397624",
        waypoint: "#b32343",
      };
}

/**
 * Reliable raster/PMTiles aviation basemap style (CARTO Dark/Voyager with OSM fallback).
 * Works cleanly in WebView2 and browsers with zero external vector-style CORS/glyph failures.
 */
export function buildAviationStyle(
  dark: boolean,
  pmtilesUrl: string | null,
  cartoKey: string | null = null,
): StyleSpecification {
  const c = aviationColors(dark);
  if (pmtilesUrl) {
    return {
      version: 8,
      sources: { basemap: { type: "vector", url: `pmtiles://${pmtilesUrl}` } },
      layers: [
        { id: "background", type: "background", paint: { "background-color": c.water } },
        { id: "land-fill", type: "fill", source: "basemap", "source-layer": "earth", paint: { "fill-color": c.land } },
      ],
    };
  }

  const variant = dark ? "dark_all" : "rastertiles/voyager";
  const qs = cartoKey ? `?key=${encodeURIComponent(cartoKey)}` : "";
  const tiles = [
    `https://a.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}@2x.png${qs}`,
    `https://b.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}@2x.png${qs}`,
    `https://c.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}@2x.png${qs}`,
    `https://d.basemaps.cartocdn.com/${variant}/{z}/{x}/{y}@2x.png${qs}`,
  ];

  return {
    version: 8,
    sources: {
      basemap: {
        type: "raster",
        tiles,
        tileSize: 256,
        maxzoom: 19,
        attribution: "&copy; OpenStreetMap &copy; CARTO",
      },
    },
    layers: [
      { id: "background", type: "background", paint: { "background-color": c.water } },
      {
        id: "basemap-layer",
        type: "raster",
        source: "basemap",
        paint: { "raster-fade-duration": 80 },
      },
    ],
  };
}
