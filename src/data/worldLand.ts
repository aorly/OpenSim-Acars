import type { FeatureCollection, Polygon } from "geojson";

/**
 * Compact, zero-network offline landmass polygons (Iberia, Portugal islands, Western Europe,
 * North Africa, UK/Ireland, Americas/Africa simplified) so the local MapLibre map renders
 * crisp coastlines in <30ms even before a full PMTiles basemap is configured.
 */
export const OFFLINE_LAND_GEOJSON: FeatureCollection<Polygon> = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { name: "Iberia & Western Europe" },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [-9.5, 38.7], [-9.2, 40.1], [-8.9, 41.8], [-9.3, 43.0], [-7.0, 43.6],
          [-2.0, 43.4], [-1.5, 44.8], [-4.5, 48.4], [2.0, 51.0], [5.0, 53.3],
          [8.6, 54.0], [10.0, 57.7], [12.5, 55.6], [19.0, 54.5], [24.0, 57.0],
          [28.0, 60.0], [30.0, 50.0], [28.0, 42.0], [23.5, 37.5], [16.0, 38.0],
          [12.5, 41.8], [9.0, 44.4], [5.4, 43.3], [3.2, 42.3], [0.2, 38.7],
          [-2.2, 36.7], [-5.4, 36.0], [-7.4, 37.2], [-8.9, 37.0], [-9.5, 38.7],
        ]],
      },
    },
    {
      type: "Feature",
      properties: { name: "Great Britain" },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [-5.6, 50.1], [-3.2, 51.4], [-4.8, 53.3], [-3.1, 54.9], [-5.0, 58.6],
          [-2.0, 57.7], [-1.4, 55.0], [1.7, 52.6], [1.3, 51.1], [-2.5, 50.6], [-5.6, 50.1],
        ]],
      },
    },
    {
      type: "Feature",
      properties: { name: "Ireland" },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [-10.2, 51.8], [-9.5, 53.5], [-8.2, 55.2], [-6.0, 55.1],
          [-6.2, 53.3], [-6.5, 52.2], [-8.5, 51.6], [-10.2, 51.8],
        ]],
      },
    },
    {
      type: "Feature",
      properties: { name: "Madeira" },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [-17.27, 32.82], [-16.65, 32.74], [-16.85, 32.63], [-17.25, 32.70], [-17.27, 32.82],
        ]],
      },
    },
    {
      type: "Feature",
      properties: { name: "Azores (Sao Miguel)" },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [-25.85, 37.85], [-25.13, 37.84], [-25.15, 37.72], [-25.82, 37.74], [-25.85, 37.85],
        ]],
      },
    },
    {
      type: "Feature",
      properties: { name: "Azores (Terceira)" },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [-27.38, 38.79], [-27.04, 38.78], [-27.07, 38.65], [-27.36, 38.67], [-27.38, 38.79],
        ]],
      },
    },
    {
      type: "Feature",
      properties: { name: "North Africa" },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [-17.0, 14.7], [-13.2, 27.9], [-9.6, 30.4], [-5.8, 35.8], [3.0, 36.8],
          [10.2, 37.0], [15.0, 32.0], [25.0, 31.5], [32.5, 31.2], [35.0, 20.0],
          [10.0, 10.0], [-17.0, 14.7],
        ]],
      },
    },
    {
      type: "Feature",
      properties: { name: "Canary Islands (Tenerife & Gran Canaria)" },
      geometry: {
        type: "Polygon",
        coordinates: [[
          [-16.92, 28.36], [-16.12, 28.58], [-16.38, 28.02], [-16.85, 28.10], [-16.92, 28.36],
        ]],
      },
    },
  ],
};
