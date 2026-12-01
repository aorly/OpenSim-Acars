import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol } from "pmtiles";
import type { ActiveDispatch, SimSnapshot } from "../types/acars";
import type { AiracAirport } from "../engine/airacCache";

interface FlightMapProps {
  theme: "dark" | "light";
  dispatch: ActiveDispatch;
  sim: SimSnapshot;
  trackCoords: Array<[number, number]>;
  airacCycle: string;
  airacAirports: AiracAirport[];
  pmtilesUrl: string | null;
  cartoKey?: string | null;
}

let pmtilesProtocolRegistered = false;

function ensurePmtilesProtocol() {
  if (pmtilesProtocolRegistered) return;
  const protocol = new Protocol();
  maplibregl.addProtocol("pmtiles", protocol.tile);
  pmtilesProtocolRegistered = true;
}

function zoomForAltitude(sim: SimSnapshot): number {
  if (sim.on_ground || sim.altitude_agl_ft < 400) return 14.5;
  if (sim.altitude_agl_ft < 2500) return 11.5;
  if (sim.altitude_msl_ft < 10000) return 9.5;
  if (sim.altitude_msl_ft < 20000) return 7.5;
  return 5.8;
}

function greatCircleArc(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number,
  steps = 64,
): Array<[number, number]> {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const φ1 = toRad(lat1);
  const λ1 = toRad(lon1);
  const φ2 = toRad(lat2);
  const λ2 = toRad(lon2);

  const d =
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin((φ2 - φ1) / 2) ** 2 +
          Math.cos(φ1) * Math.cos(φ2) * Math.sin((λ2 - λ1) / 2) ** 2,
      ),
    );
  if (d < 1e-6) {
    return [
      [lon1, lat1],
      [lon2, lat2],
    ];
  }

  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    pts.push([toDeg(Math.atan2(y, x)), toDeg(Math.atan2(z, Math.sqrt(x * x + y * y)))]);
  }
  return pts;
}

function buildAviationStyle(
  mapDark: boolean,
  pmtilesUrl: string | null,
  cartoKey: string | null,
): maplibregl.StyleSpecification {
  if (pmtilesUrl) {
    return {
      version: 8,
      sources: {
        basemap: { type: "vector", url: `pmtiles://${pmtilesUrl}` },
      },
      layers: [
        {
          id: "background",
          type: "background",
          paint: { "background-color": mapDark ? "#0d0a1a" : "#ece9f7" },
        },
        {
          id: "land-fill",
          type: "fill",
          source: "basemap",
          "source-layer": "earth",
          paint: { "fill-color": mapDark ? "#1a1533" : "#e0dbf2" },
        },
      ],
    };
  }

  const tileVariant = mapDark ? "dark_all" : "rastertiles/voyager";
  const qs = cartoKey ? `?key=${encodeURIComponent(cartoKey)}` : "";
  const tiles = cartoKey
    ? [
        `https://a.basemaps.cartocdn.com/${tileVariant}/{z}/{x}/{y}@2x.png${qs}`,
        `https://b.basemaps.cartocdn.com/${tileVariant}/{z}/{x}/{y}@2x.png${qs}`,
        `https://c.basemaps.cartocdn.com/${tileVariant}/{z}/{x}/{y}@2x.png${qs}`,
      ]
    : ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"];

  return {
    version: 8,
    sources: {
      basemap: {
        type: "raster",
        tiles,
        tileSize: 256,
        maxzoom: 18,
      },
    },
    layers: [
      {
        id: "background",
        type: "background",
        paint: { "background-color": mapDark ? "#0d0a1a" : "#e8e6f2" },
      },
      {
        id: "basemap-layer",
        type: "raster",
        source: "basemap",
        paint: {
          "raster-fade-duration": 80,
          // When using OSM without a CARTO key in dark mode, dim & cool it slightly
          "raster-brightness-max": !cartoKey && mapDark ? 0.55 : 1.0,
          "raster-saturation": !cartoKey && mapDark ? -0.4 : 0.0,
        },
      },
    ],
  };
}

function createIcaoBadge(icao: string, role: "dep" | "arr"): HTMLDivElement {
  const el = document.createElement("div");
  el.className = `map-icao-pin map-icao-${role}`;
  el.textContent = icao;
  return el;
}

function createAircraftEl(): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "map-aircraft-marker";
  el.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="#ffbf46" stroke="#230c93" stroke-width="1.5" xmlns="http://www.w3.org/2000/svg"><path d="M12 2L14.5 9.5L21 12.5V14.5L14.5 13L14 18.5L17 20.5V22L12 20.5L7 22V20.5L10 18.5L9.5 13L3 14.5V12.5L9.5 9.5L12 2Z"/></svg>`;
  return el;
}

export function FlightMap({
  theme,
  dispatch,
  sim,
  trackCoords,
  airacCycle,
  airacAirports,
  pmtilesUrl,
  cartoKey = null,
}: FlightMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const acMarkerRef = useRef<maplibregl.Marker | null>(null);

  const [followPlane, setFollowPlane] = useState(true);
  const [mapDark, setMapDark] = useState(theme === "dark");

  useEffect(() => {
    setMapDark(theme === "dark");
  }, [theme]);

  useEffect(() => {
    if (!containerRef.current) return;
    ensurePmtilesProtocol();

    const dptLon = dispatch.departure.lon ?? sim.lon;
    const dptLat = dispatch.departure.lat ?? sim.lat;
    const arrLon = dispatch.arrival.lon ?? sim.lon;
    const arrLat = dispatch.arrival.lat ?? sim.lat;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildAviationStyle(mapDark, pmtilesUrl, cartoKey),
      center: sim.connected ? [sim.lon, sim.lat] : [(dptLon + arrLon) / 2, (dptLat + arrLat) / 2],
      zoom: sim.connected ? zoomForAltitude(sim) : 5,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    // Pause auto-follow if the pilot manually drags the map
    map.on("dragstart", () => setFollowPlane(false));

    const depMarker = new maplibregl.Marker({
      element: createIcaoBadge(dispatch.departure.icao, "dep"),
      anchor: "bottom",
    })
      .setLngLat([dptLon, dptLat])
      .addTo(map);

    const arrMarker = new maplibregl.Marker({
      element: createIcaoBadge(dispatch.arrival.icao, "arr"),
      anchor: "bottom",
    })
      .setLngLat([arrLon, arrLat])
      .addTo(map);

    const acMarker = new maplibregl.Marker({
      element: createAircraftEl(),
      rotationAlignment: "map",
      rotation: sim.heading_true,
    })
      .setLngLat([sim.lon, sim.lat])
      .addTo(map);

    acMarkerRef.current = acMarker;

    map.on("load", () => {
      const routeColor = mapDark ? "#ffbf46" : "#230c93";
      const waypoints = dispatch.simbrief.waypoints ?? [];

      // Use real AIRAC / SimBrief waypoints when available, else smooth great-circle arc
      const routeCoords: Array<[number, number]> =
        waypoints.length >= 2
          ? [
              [dptLon, dptLat],
              ...waypoints.map((w): [number, number] => [w.lon, w.lat]),
              [arrLon, arrLat],
            ]
          : greatCircleArc(dptLon, dptLat, arrLon, arrLat);

      map.addSource("planned-route", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: routeCoords },
        },
      });

      map.addLayer({
        id: "planned-route-glow",
        type: "line",
        source: "planned-route",
        paint: {
          "line-color": routeColor,
          "line-width": 6,
          "line-opacity": 0.2,
        },
      });

      map.addLayer({
        id: "planned-route-line",
        type: "line",
        source: "planned-route",
        paint: {
          "line-color": routeColor,
          "line-width": 2.2,
          "line-dasharray": [3, 2],
        },
      });

      // Plot AIRAC / SimBrief route waypoints
      if (waypoints.length > 0) {
        map.addSource("route-waypoints", {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: waypoints.map((w) => ({
              type: "Feature" as const,
              properties: { ident: w.ident, isSidStar: Boolean(w.is_sid_star) },
              geometry: { type: "Point" as const, coordinates: [w.lon, w.lat] },
            })),
          },
        });

        map.addLayer({
          id: "route-waypoints-dots",
          type: "circle",
          source: "route-waypoints",
          paint: {
            "circle-radius": ["case", ["get", "isSidStar"], 3.5, 2.5],
            "circle-color": ["case", ["get", "isSidStar"], "#e83151", routeColor],
            "circle-stroke-width": 1,
            "circle-stroke-color": "#0f0c1d",
          },
        });
      }

      // Plot AIRAC runways for departure & arrival (highlighting planned SimBrief RWYs)
      const plannedDepRwy = (dispatch.simbrief.departure_rwy ?? "").toUpperCase();
      const plannedArrRwy = (dispatch.simbrief.arrival_rwy ?? "").toUpperCase();
      const allRunways = [
        ...(dispatch.departure.runways ?? []).map((r) => ({
          ...r,
          planned: plannedDepRwy !== "" && r.ident.toUpperCase() === plannedDepRwy,
        })),
        ...(dispatch.arrival.runways ?? []).map((r) => ({
          ...r,
          planned: plannedArrRwy !== "" && r.ident.toUpperCase() === plannedArrRwy,
        })),
      ];

      if (allRunways.length > 0) {
        map.addSource("airac-runways", {
          type: "geojson",
          data: {
            type: "FeatureCollection",
            features: allRunways.map((r) => ({
              type: "Feature" as const,
              properties: { ident: r.ident, planned: r.planned },
              geometry: {
                type: "LineString" as const,
                coordinates: [
                  [r.lon, r.lat],
                  [r.end_lon, r.end_lat],
                ],
              },
            })),
          },
        });

        map.addLayer({
          id: "airac-runways-lines",
          type: "line",
          source: "airac-runways",
          paint: {
            "line-color": ["case", ["get", "planned"], "#84c959", "#a9a2c9"],
            "line-width": ["case", ["get", "planned"], 4, 2.2],
          },
        });
      }

      map.addSource("flown-track", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: trackCoords },
        },
      });

      map.addLayer({
        id: "flown-track-line",
        type: "line",
        source: "flown-track",
        paint: {
          "line-color": "#84c959",
          "line-width": 3,
        },
      });

      if (airacAirports.length > 0) {
        const airportFeatures = airacAirports
          .filter((a) => a.icao !== dispatch.departure.icao && a.icao !== dispatch.arrival.icao)
          .slice(0, 300)
          .map((a) => ({
            type: "Feature" as const,
            properties: { icao: a.icao },
            geometry: { type: "Point" as const, coordinates: [a.lon, a.lat] },
          }));

        map.addSource("airac-airports", {
          type: "geojson",
          data: { type: "FeatureCollection", features: airportFeatures },
        });

        map.addLayer({
          id: "airac-airports-dots",
          type: "circle",
          source: "airac-airports",
          paint: {
            "circle-radius": 2.2,
            "circle-color": "#8a82b5",
            "circle-opacity": 0.65,
          },
        });
      }

      if (!sim.connected && (dptLon !== arrLon || dptLat !== arrLat)) {
        const bounds = new maplibregl.LngLatBounds();
        bounds.extend([dptLon, dptLat]);
        bounds.extend([arrLon, arrLat]);
        map.fitBounds(bounds, { padding: 44, maxZoom: 7, duration: 0 });
      }
    });

    mapRef.current = map;

    return () => {
      depMarker.remove();
      arrMarker.remove();
      acMarker.remove();
      acMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [mapDark, dispatch.departure.icao, dispatch.arrival.icao, pmtilesUrl, cartoKey]);

  // Live aircraft update + altitude-based auto-follow & auto-zoom
  useEffect(() => {
    if (acMarkerRef.current) {
      acMarkerRef.current.setLngLat([sim.lon, sim.lat]);
      acMarkerRef.current.setRotation(sim.heading_true);
    }

    const map = mapRef.current;
    if (!map) return;

    if (followPlane && sim.connected) {
      map.easeTo({
        center: [sim.lon, sim.lat],
        zoom: zoomForAltitude(sim),
        duration: 600,
      });
    }

    if (!map.isStyleLoaded()) return;
    const trackSource = map.getSource("flown-track") as maplibregl.GeoJSONSource | undefined;
    if (trackSource) {
      trackSource.setData({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: trackCoords },
      });
    }
  }, [sim.lat, sim.lon, sim.heading_true, sim.altitude_msl_ft, sim.altitude_agl_ft, sim.on_ground, sim.connected, followPlane, trackCoords]);

  return (
    <div className="map-card">
      <div ref={containerRef} className="map-canvas" />
      <div className="map-controls-left">
        <button
          type="button"
          className={`map-pill-btn ${followPlane ? "active" : ""}`}
          onClick={() => setFollowPlane((f) => !f)}
        >
          {followPlane ? "Auto-Follow: ON" : "Auto-Follow: OFF"}
        </button>
        <button
          type="button"
          className="map-pill-btn"
          onClick={() => setMapDark((d) => !d)}
        >
          {mapDark ? "Dark Map" : "Light Map"}
        </button>
      </div>
      <div className="map-legend tabular">
        <span>
          {dispatch.departure.icao} → {dispatch.arrival.icao}
          {(dispatch.simbrief.waypoints?.length ?? 0) > 0
            ? ` · ${dispatch.simbrief.waypoints!.length} wpts`
            : ""}
        </span>
        <span>AIRAC {airacCycle}</span>
      </div>
    </div>
  );
}
