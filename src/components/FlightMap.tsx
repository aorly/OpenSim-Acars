import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol } from "pmtiles";
import {MapWeather} from "./MapWeather";
import { aviationColors, buildAviationStyle, quietBasemapStyle } from "./mapStyle";
import {
  fetchCompanyTraffic,
  fetchRainViewerTileUrl,
  type OnlineTrafficPilot,
} from "../services/networkService";
import type { ActiveDispatch, SimSnapshot } from "../types/acars";
import type { AiracAirport } from "../engine/airacCache";

interface FlightMapProps {
  theme: "dark" | "light";
  dispatch: ActiveDispatch;
  sim: SimSnapshot;
  trackCoords: Array<[number, number]>;
  airacAirports: AiracAirport[];
  pmtilesUrl: string | null;
  cartoKey?: string | null;
  apiBaseUrl?: string;
  apiKey?: string;
  efbMode?: boolean;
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

function createTrafficEl(pilot: OnlineTrafficPilot): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "map-traffic-marker";
  const fl = pilot.altitudeFt >= 10000 ? `FL${Math.round(pilot.altitudeFt / 100)}` : `${pilot.altitudeFt} ft`;
  const route = pilot.dep && pilot.arr ? ` · ${pilot.dep}→${pilot.arr}` : "";
  const who = pilot.pilotName ? ` · ${pilot.pilotName}` : "";
  el.title = `${pilot.callsign}${pilot.aircraft ? ` (${pilot.aircraft})` : ""}${who} · ${fl} · ${pilot.gsKt} kt${route}`;
  el.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style="transform:rotate(${pilot.heading}deg)"><path d="M12 2L14.5 9.5L21 12.5V14.5L14.5 13L14 18.5L17 20.5V22L12 20.5L7 22V20.5L10 18.5L9.5 13L3 14.5V12.5L9.5 9.5L12 2Z"/></svg><span>${pilot.callsign}</span>`;
  return el;
}

export function FlightMap({
  theme,
  dispatch,
  sim,
  trackCoords,
  airacAirports,
  pmtilesUrl,
  cartoKey = null,
  apiBaseUrl = "",
  apiKey = "",
  efbMode = false,
}: FlightMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgOverlayRef = useRef<SVGSVGElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const acMarkerRef = useRef<maplibregl.Marker | null>(null);
  const trafficMarkersRef = useRef<maplibregl.Marker[]>([]);
  const routeCoordsRef = useRef<Array<[number, number]>>([]);
  const trackCoordsRef = useRef<Array<[number, number]>>([]);

  const [followPlane, setFollowPlane] = useState(!efbMode);
  const [mapDark, setMapDark] = useState(theme === "dark");
  const [weatherMap,setWeatherMap]=useState<maplibregl.Map|null>(null);
  const [showWeather,setShowWeather]=useState(false);
  const [showRadar, setShowRadar] = useState(false);
  const [showTraffic, setShowTraffic] = useState(efbMode);
  const [radarUrl, setRadarUrl] = useState<string | null>(null);
  const [traffic, setTraffic] = useState<OnlineTrafficPilot[]>([]);

  function fitWholeRoute() {
    const map = mapRef.current;
    if (!map) return;
    const dptLon = dispatch.departure.lon ?? sim.lon;
    const dptLat = dispatch.departure.lat ?? sim.lat;
    const arrLon = dispatch.arrival.lon ?? sim.lon;
    const arrLat = dispatch.arrival.lat ?? sim.lat;
    const bounds = new maplibregl.LngLatBounds();
    if (Number.isFinite(dptLon) && Number.isFinite(dptLat)) bounds.extend([dptLon, dptLat]);
    if (Number.isFinite(arrLon) && Number.isFinite(arrLat)) bounds.extend([arrLon, arrLat]);
    (dispatch.simbrief.waypoints ?? []).forEach((w) => {
      if (Number.isFinite(w.lon) && Number.isFinite(w.lat) && (w.lon !== 0 || w.lat !== 0)) {
        bounds.extend([w.lon, w.lat]);
      }
    });
    if (bounds.isEmpty()) return;
    setFollowPlane(false);
    map.resize();
    map.fitBounds(bounds, { padding: 48, maxZoom: 7, duration: 400 });
  }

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
      transformStyle: (_previous, next) => pmtilesUrl ? next : quietBasemapStyle(next, mapDark),
      center: !efbMode && sim.connected ? [sim.lon, sim.lat] : [(dptLon + arrLon) / 2, (dptLat + arrLat) / 2],
      zoom: !efbMode && sim.connected ? zoomForAltitude(sim) : 6,
      attributionControl: { compact: true },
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

    const wptMarkers: maplibregl.Marker[] = [];

    const waypoints = dispatch.simbrief.waypoints ?? [];
    const routeCoords: Array<[number, number]> =
      waypoints.length >= 2
        ? [
            [dptLon, dptLat],
            ...waypoints
              .filter((w) => Number.isFinite(w.lon) && Number.isFinite(w.lat) && (w.lon !== 0 || w.lat !== 0))
              .map((w): [number, number] => [Number(w.lon), Number(w.lat)]),
            [arrLon, arrLat],
          ]
        : greatCircleArc(dptLon, dptLat, arrLon, arrLat);
    routeCoordsRef.current = routeCoords;

    const drawSvgOverlay = () => {
      const svg = svgOverlayRef.current;
      if (!svg) return;
      const colors = aviationColors(mapDark);
      const projectPts = (coords: Array<[number, number]>) =>
        coords
          .map(([lon, lat]) => {
            const p = map.project([lon, lat]);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          })
          .join(" ");

      const plannedStr = routeCoordsRef.current.length >= 2 ? projectPts(routeCoordsRef.current) : "";
      const flownStr = trackCoordsRef.current.length >= 2 ? projectPts(trackCoordsRef.current) : "";
      const wptDots = waypoints
        .filter((w) => Number.isFinite(w.lon) && Number.isFinite(w.lat) && (w.lon !== 0 || w.lat !== 0))
        .map((w) => {
          const p = map.project([w.lon, w.lat]);
          return `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${w.is_sid_star ? 3.5 : 2.8}" fill="${w.is_sid_star ? colors.waypoint : colors.route}" stroke="${colors.land}" stroke-width="1.2" />`;
        })
        .join("");

      svg.innerHTML =
        (plannedStr
          ? `<polyline points="${plannedStr}" fill="none" stroke="${colors.land}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.85" />` +
            `<polyline points="${plannedStr}" fill="none" stroke="${colors.route}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity="0.95" />`
          : "") +
        (flownStr
          ? `<polyline points="${flownStr}" fill="none" stroke="${colors.track}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />`
          : "") +
        wptDots;
    };

    map.on("render", drawSvgOverlay);
    map.on("move", drawSvgOverlay);
    map.on("resize", drawSvgOverlay);

    map.on("load", () => {
      const colors = aviationColors(mapDark);
      const routeColor = colors.route;
      drawSvgOverlay();

      map.addSource("planned-route", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: routeCoords },
        },
      });

      map.addLayer({
        id: "planned-route-casing",
        type: "line",
        source: "planned-route",
        paint: {
          "line-color": colors.land,
          "line-width": 5,
          "line-opacity": 0.95,
        },
      });

      map.addLayer({
        id: "planned-route-line",
        type: "line",
        source: "planned-route",
        paint: {
          "line-color": routeColor,
          "line-width": 2.4,
          "line-opacity": 0.92,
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
            "circle-radius": ["case", ["get", "isSidStar"], 3.5, 2.8],
            "circle-color": ["case", ["get", "isSidStar"], colors.waypoint, routeColor],
            "circle-stroke-width": 1.2,
            "circle-stroke-color": colors.land,
          },
        });

        if (efbMode) {
          const step = Math.max(1, Math.ceil(waypoints.length / 10));
          waypoints.forEach((w, idx) => {
            if (idx % step !== 0 && idx !== waypoints.length - 1) return;
            const pill = document.createElement("div");
            pill.className = "map-wpt-pill";
            pill.textContent = w.ident;
            pill.title = `${w.ident}${w.via ? ` via ${w.via}` : ""}`;
            const mk = new maplibregl.Marker({ element: pill, anchor: "bottom", offset: [0, -5] })
              .setLngLat([w.lon, w.lat])
              .addTo(map);
            wptMarkers.push(mk);
          });
        }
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
            "line-color": ["case", ["get", "planned"], colors.track, colors.runway],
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
          "line-color": colors.track,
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
            "circle-color": colors.runway,
            "circle-opacity": 0.65,
          },
        });
      }

      if ((efbMode || !sim.connected) && (dptLon !== arrLon || dptLat !== arrLat)) {
        requestAnimationFrame(() => {
          if (!containerRef.current || containerRef.current.clientHeight < 120) return;
          map.resize();
          const bounds = new maplibregl.LngLatBounds();
          if (Number.isFinite(dptLon) && Number.isFinite(dptLat)) bounds.extend([dptLon, dptLat]);
          if (Number.isFinite(arrLon) && Number.isFinite(arrLat)) bounds.extend([arrLon, arrLat]);
          waypoints.forEach((w) => {
            if (Number.isFinite(w.lon) && Number.isFinite(w.lat) && (w.lon !== 0 || w.lat !== 0)) {
              bounds.extend([w.lon, w.lat]);
            }
          });
          if (!bounds.isEmpty()) {
            map.fitBounds(bounds, { padding: 48, maxZoom: 7, duration: 0 });
          }
        });
      }
    });

    mapRef.current = map;setWeatherMap(map);
    const resizeObserver = new ResizeObserver(() => {
      if (containerRef.current?.clientWidth && containerRef.current.clientHeight) map.resize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      wptMarkers.forEach((m) => m.remove());
      depMarker.remove();
      arrMarker.remove();
      acMarker.remove();
      acMarkerRef.current = null;
      map.remove();
      mapRef.current = null;setWeatherMap(null);
    };
  }, [mapDark, dispatch.departure.icao, dispatch.arrival.icao, pmtilesUrl, cartoKey, efbMode]);

  // Live aircraft update + altitude-based auto-follow & auto-zoom
  useEffect(() => {
    trackCoordsRef.current = trackCoords;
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

  // Poll free RainViewer global precipitation radar tiles when WX Radar is enabled
  useEffect(() => {
    if (!showRadar) {
      setRadarUrl(null);
      return;
    }
    let cancelled = false;
    const load = () => {
      void fetchRainViewerTileUrl().then((url) => {
        if (!cancelled) setRadarUrl(url);
      });
    };
    load();
    const id = window.setInterval(load, 300000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [showRadar]);

  // Apply/remove RainViewer raster layer above basemap
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const syncRadar = () => {
      try {
        if (map.getLayer("rainviewer-radar-layer")) map.removeLayer("rainviewer-radar-layer");
        if (map.getSource("rainviewer-radar")) map.removeSource("rainviewer-radar");
        if (!showRadar || !radarUrl) return;
        map.addSource("rainviewer-radar", {
          type: "raster",
          tiles: [radarUrl],
          tileSize: 256,
          maxzoom: 7,
        });
        const beforeId = map.getLayer("planned-route-casing") ? "planned-route-casing" : undefined;
        map.addLayer(
          {
            id: "rainviewer-radar-layer",
            type: "raster",
            source: "rainviewer-radar",
            paint: { "raster-opacity": 0.72, "raster-fade-duration": 150 },
          },
          beforeId,
        );
      } catch {
        // Style still initializing; retry once idle
        map.once("idle", syncRadar);
      }
    };

    if (map.loaded() || map.isStyleLoaded()) {
      syncRadar();
    } else {
      map.once("load", syncRadar);
    }
  }, [showRadar, radarUrl, mapDark, cartoKey, efbMode]);

  // Poll live company (VA) traffic every 30s when Company Traffic is enabled
  useEffect(() => {
    if (!showTraffic || !apiBaseUrl) {
      setTraffic([]);
      return;
    }
    let cancelled = false;
    const load = () => {
      void fetchCompanyTraffic(apiBaseUrl, apiKey, dispatch.callsign).then((list) => {
        if (!cancelled) setTraffic(list);
      });
    };
    load();
    const id = window.setInterval(load, 30000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [showTraffic, apiBaseUrl, apiKey, dispatch.callsign]);

  // Render online traffic markers on map
  useEffect(() => {
    trafficMarkersRef.current.forEach((m) => m.remove());
    trafficMarkersRef.current = [];
    const map = mapRef.current;
    if (!map || !showTraffic || traffic.length === 0) return;

    trafficMarkersRef.current = traffic.map((p) =>
      new maplibregl.Marker({ element: createTrafficEl(p), anchor: "center" })
        .setLngLat([p.lon, p.lat])
        .addTo(map),
    );
    return () => {
      trafficMarkersRef.current.forEach((m) => m.remove());
      trafficMarkersRef.current = [];
    };
  }, [traffic, showTraffic, mapDark]);

  return (
    <div className={`map-card ${efbMode ? "efb-map-full" : ""}`} data-map-theme={mapDark ? "dark" : "light"}>
      <div ref={containerRef} className="map-canvas" />
      <svg ref={svgOverlayRef} className="map-route-svg" aria-hidden="true" />
      <div className="map-controls-left"><button type="button" className={`map-pill-btn ${showWeather?'active':''}`} aria-expanded={showWeather} onClick={()=>setShowWeather(v=>!v)}>Weather layers</button>
        <button
          type="button"
          className={`map-pill-btn ${followPlane ? "active" : ""}`}
          aria-pressed={followPlane}
          onClick={() => setFollowPlane((f) => !f)}
        >
          {followPlane ? "Following aircraft" : "Follow aircraft"}
        </button>
        {efbMode && (
          <button type="button" className="map-pill-btn" onClick={fitWholeRoute}>
            Fit Route
          </button>
        )}
        <button
          type="button"
          className={`map-pill-btn ${showRadar ? "active" : ""}`}
          aria-pressed={showRadar}
          onClick={() => setShowRadar((r) => !r)}
        >
          {showRadar ? (radarUrl ? "WX Radar" : "WX Radar…") : "WX Radar"}
        </button>
        <button
          type="button"
          className={`map-pill-btn ${showTraffic ? "active" : ""}`}
          aria-pressed={showTraffic}
          onClick={() => setShowTraffic((t) => !t)}
        >
          Company{showTraffic && traffic.length > 0 ? ` (${traffic.length})` : ""}
        </button>
        <button
          type="button"
          className="map-pill-btn"
          aria-label={mapDark ? "Switch to light basemap" : "Switch to dark basemap"}
          onClick={() => setMapDark((d) => !d)}
        >
          {mapDark ? "Dark" : "Light"}
        </button>
      </div><MapWeather dark={mapDark} map={weatherMap} open={showWeather} onClose={()=>setShowWeather(false)}/>
    </div>
  );
}
