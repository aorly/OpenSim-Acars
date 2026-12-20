import {desktopGround,navSource} from "../services/localMapGround";
import type {GroundLayout} from '../services/groundLayout';
import type {TaxiMapRoute} from '../services/taxiRoute';
import {AirportGroundOverlay} from "./AirportGroundOverlay";
import {nearAirport,nearestSurfaceAirport,validPosition} from "../services/workspaceGuidance";
import type {MapContact} from "./ConnectionHealth";
import {routePoints,unwrapCoordinates} from "../services/routeGeometry";
import {RouteLayers} from "./RouteLayers";
import { useEffect, useRef, useState, useMemo } from "react";
import * as maplibregl from "maplibre-gl";
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
// MapLibre v6 cannot resolve its sibling worker after Vite bundles the main module.
maplibregl.setWorkerUrl(mapWorkerUrl);
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol } from "pmtiles";
import {MapWeather} from "./MapWeather";
import { aviationColors, buildAviationStyle } from "./mapStyle";
import {
  fetchCompanyTraffic,
  fetchRainViewerTileUrl,
  type OnlineTrafficPilot,
} from "../services/networkService";
import type { ActiveDispatch, SimSnapshot } from "../types/acars";
import type { AiracAirport } from "../engine/airacCache";

interface FlightMapProps {
  recorded?:boolean;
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
  ground?:Record<string,GroundLayout|null>;workspaceKey?:string;taxiView?:TaxiMapRoute|null;
  groundAirport?:"departure"|"arrival"|null;
  onHealth?:(value:MapContact)=>void;
  onGroundChange?:(value:"departure"|"arrival"|null)=>void;
  ownPilotId?:number;
  ownPirepId?:string|null;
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
  el.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style="transform:rotate(${pilot.heading}deg)"><path d="M12 2L14.5 9.5L21 12.5V14.5L14.5 13L14 18.5L17 20.5V22L12 20.5L7 22V20.5L10 18.5L9.5 13L3 14.5V12.5L9.5 9.5L12 2Z"/></svg>`;
  const label=document.createElement("span");label.textContent=pilot.callsign;el.appendChild(label);
  return el;
}

export function FlightMap({
  recorded=false,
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
  ground,workspaceKey,taxiView,groundAirport=null,
  onGroundChange,
  onHealth,
  ownPilotId,
  ownPirepId,
}: FlightMapProps) {
  const desktopNav=efbMode&&!recorded&&"__TAURI_INTERNALS__" in window;
  const healthCallback=useRef(onHealth);healthCallback.current=onHealth;
  const groundRef=useRef(groundAirport);groundRef.current=groundAirport;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const route=useMemo(()=>routePoints(dispatch),[dispatch]);
  const routeKey=JSON.stringify(route);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const acMarkerRef = useRef<maplibregl.Marker | null>(null);
  const trafficMarkersRef = useRef<maplibregl.Marker[]>([]);

  const manualZoom=useRef(false);
  const [followPlane, setFollowPlane] = useState(!efbMode || !!(efbMode&&!recorded&&"__TAURI_INTERNALS__" in window&&sim.connected&&sim.on_ground));
  const followRef=useRef(followPlane);followRef.current=followPlane;
  const [mapDark, setMapDark] = useState(theme === "dark");
  const [weatherMap,setWeatherMap]=useState<maplibregl.Map|null>(null);
  const [nearbySurface,setNearbySurface]=useState<"departure"|"arrival"|null>(null);
  useEffect(()=>{
    if(!weatherMap||!efbMode||recorded||!("__TAURI_INTERNALS__" in window))return;
    const update=()=>{
      const center=weatherMap.getCenter();
      const closest=(["departure","arrival"] as const).flatMap(side=>{
        const a=dispatch[side];
        return a.lat!=null&&a.lon!=null?[{side,d:center.distanceTo(new maplibregl.LngLat(a.lon,a.lat))}]:[];
      }).sort((a,b)=>a.d-b.d)[0];
      setNearbySurface(weatherMap.getZoom()>=12&&closest&&closest.d<9000?closest.side:null);
    };
    update();weatherMap.on("moveend",update);return()=>{weatherMap.off("moveend",update);};
  },[weatherMap,efbMode,recorded,dispatch.departure,dispatch.arrival]);
  const followingGround=desktopNav && followPlane && sim.metric_availability?.lat!==false && sim.metric_availability?.lon!==false && sim.connected && sim.on_ground && validPosition(sim.lat,sim.lon);
  const [facilities,setFacilities]=useState<{ident:string;lat:number;lon:number}[]>([]);
  const grid=followingGround?Math.floor(sim.lat*10)+","+Math.floor(sim.lon*10):"";
  useEffect(()=>{
    setFacilities([]);
    if(!grid)return;
    let active=true;
    async function refresh(){
      try {
        const {invoke}=await import("@tauri-apps/api/core");
        const rows=await invoke<typeof facilities>("nearby_sim_airports");
        if(active)setFacilities(rows);
      } catch { /* The installed airport catalogue and dispatch endpoints remain available. */ }
    }
    void refresh();
    const timer=setInterval(refresh,30000);
    return ()=>{active=false;clearInterval(timer);};
  },[grid]);
  const ownAirport=useMemo(()=>followingGround?nearestSurfaceAirport(
    sim.lat,sim.lon,facilities,[dispatch.departure,dispatch.arrival],airacAirports
  ):null,[followingGround,sim.lat,sim.lon,facilities,dispatch.departure,dispatch.arrival,airacAirports]);
  const selectedSide=groundAirport??nearbySurface;
  const surfaceIcao=desktopNav&&followPlane?ownAirport:selectedSide?dispatch[selectedSide].icao:null;
  const planned=surfaceIcao===dispatch.departure.icao||surfaceIcao===dispatch.arrival.icao;
  const otherIcao=planned?null:surfaceIcao;
  const [otherLayout,setOtherLayout]=useState<GroundLayout|null>(null);
  useEffect(()=>{
    if(!otherIcao)return;
    let active=true,revision=0;
    async function load(){
      const request=++revision;
      const layout=await desktopGround(otherIcao!,navSource(),sim.connected).catch(()=>null);
      if(active&&request===revision)setOtherLayout(layout);
    }
    void load();window.addEventListener("opensim:nav-source",load);
    return ()=>{active=false;window.removeEventListener("opensim:nav-source",load);};
  },[otherIcao,sim.connected]);
  const clearingGroundForFollow=useRef(false);
  const [showWeather,setShowWeather]=useState(false);
  const [showRadar, setShowRadar] = useState(false);
  const [showTraffic, setShowTraffic] = useState(efbMode&&!recorded);
  const [radarUrl, setRadarUrl] = useState<string | null>(null);
  const [mapNotice,setMapNotice]=useState('');
  const [retryMap,setRetryMap]=useState(0);
  const [traffic, setTraffic] = useState<OnlineTrafficPilot[]>([]);

  function fitWholeRoute() {
    const map = mapRef.current;
    if (!map) return;
    const dptLon = dispatch.departure.lon ?? sim.lon;
    const dptLat = dispatch.departure.lat ?? sim.lat;
    const arrLon = dispatch.arrival.lon ?? sim.lon;
    const arrLat = dispatch.arrival.lat ?? sim.lat;
    const bounds = new maplibregl.LngLatBounds();
    unwrapCoordinates(recorded?trackCoords:route.map(p=>[p.lon,p.lat])).forEach(p=>bounds.extend(p));
    if (bounds.isEmpty()) return;
    if(groundAirport)onGroundChange?.(null);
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
    healthCallback.current?.({state:"loading",success:null});

    const dptLon = dispatch.departure.lon ?? (positionKnown?sim.lon:0);
    const dptLat = dispatch.departure.lat ?? (positionKnown?sim.lat:0);
    const arrLon = dispatch.arrival.lon ?? dptLon;
    const arrLat = dispatch.arrival.lat ?? dptLat;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildAviationStyle(mapDark, pmtilesUrl, cartoKey),
      center: !efbMode && positionKnown ? [sim.lon, sim.lat] : [(dptLon + arrLon) / 2, (dptLat + arrLat) / 2],
      zoom: !efbMode && sim.connected ? zoomForAltitude(sim) : 6,
      attributionControl: { compact: true },
    });

    const tileTimeout=window.setTimeout(()=>healthCallback.current?.({state:"error",success:null}),25000);
    map.on("sourcedata",event=>{if(event.sourceDataType==="content"&&["openmaptiles","basemap"].includes(event.sourceId)){window.clearTimeout(tileTimeout);healthCallback.current?.({state:"ready",success:Date.now()});}});
    map.on("error",()=>healthCallback.current?.({state:"error",success:null}));
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    // Pause auto-follow if the pilot manually drags the map
    map.on("dragstart", () => setFollowPlane(false));
    map.on("zoomstart", event=>{if(event.originalEvent)manualZoom.current=true;});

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
      rotation: Number.isFinite(sim.heading_true)?sim.heading_true:0,
    })
      .setLngLat(positionKnown?[sim.lon,sim.lat]:[dptLon,dptLat])
      .addTo(map);

    acMarker.getElement().style.display=canFollow?"":"none";
    acMarkerRef.current = acMarker;

    const wptMarkers: maplibregl.Marker[] = [];

    const waypoints = (dispatch.simbrief.waypoints ?? []).filter(w=>Number.isFinite(w.lat)&&Math.abs(w.lat)<=90&&Number.isFinite(w.lon)&&Math.abs(w.lon)<=180);
    const routeCoords=unwrapCoordinates(route.map(p=>[p.lon,p.lat]));

    const onMapError=(event:maplibregl.ErrorEvent)=>{
      const message=String(event.error?.message??'Unknown map rendering error').replace(/https?:\/\/[^\s)]+/g,value=>{try{const url=new URL(value);return url.origin+url.pathname;}catch{return '[map resource]';}}).slice(0,350);
      setMapNotice('Map rendering error: '+message);
    };
    map.on('error',onMapError);
    map.on('webglcontextlost',()=>setMapNotice('Map graphics were interrupted. Retry the map without restarting your flight.'));
    setMapNotice('');
    map.on("style.load", () => {
      const colors = aviationColors(mapDark);
      const routeColor = colors.route;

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
            features: waypoints.map((w,index) => ({
              type: "Feature" as const,
              properties: { index, ident: w.ident, isSidStar: Boolean(w.is_sid_star) },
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
            pill.dataset.filedFix = idx.toString();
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

      if (!desktopNav && allRunways.length > 0) {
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
          geometry: { type: "LineString", coordinates: unwrapCoordinates(trackCoords) },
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

      if (!desktopNav && airacAirports.length > 0) {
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

      if (!followRef.current && !groundRef.current && (efbMode || !sim.connected) && (dptLon !== arrLon || dptLat !== arrLat)) {
        requestAnimationFrame(() => {
          if (!containerRef.current || containerRef.current.clientHeight < 120) return;
          map.resize();
          const bounds = new maplibregl.LngLatBounds();
          (recorded?unwrapCoordinates(trackCoords):routeCoords).forEach(p=>bounds.extend(p));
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
      window.clearTimeout(tileTimeout);
      resizeObserver.disconnect();
      wptMarkers.forEach((m) => m.remove());
      depMarker.remove();
      arrMarker.remove();
      acMarker.remove();
      acMarkerRef.current = null;
      map.remove();
      mapRef.current = null;setWeatherMap(null);
    };
  }, [mapDark, dispatch.departure.icao, dispatch.arrival.icao, pmtilesUrl, cartoKey, efbMode,routeKey,retryMap]);

  useEffect(()=>{
    if(!mapRef.current)return;
    if(!groundAirport){if(followPlane&&desktopNav)return;if(clearingGroundForFollow.current){clearingGroundForFollow.current=false;return;}if(efbMode)fitWholeRoute();return;}
    const airport=dispatch[groundAirport];
    setFollowPlane(false);
    if(validPosition(airport.lat,airport.lon)){
      const bounds=new maplibregl.LngLatBounds([airport.lon!,airport.lat],[airport.lon!,airport.lat]);
      for(const runway of airport.runways??[])for(const [lon,lat] of [[runway.lon,runway.lat],[runway.end_lon,runway.end_lat]]){
        if(validPosition(lat,lon)&&nearAirport(lat,lon,airport))bounds.extend([lon,lat]);
      }
      mapRef.current.fitBounds(bounds,{padding:70,maxZoom:14.5,duration:0});
    }
  },[groundAirport,weatherMap,dispatch.departure.lat,dispatch.departure.lon,dispatch.arrival.lat,dispatch.arrival.lon]);

  const positionKnown=sim.connected && validPosition(sim.lat,sim.lon) && sim.metric_availability?.lat!==false && sim.metric_availability?.lon!==false;
  const canFollow=positionKnown && (followPlane || !groundAirport || nearAirport(sim.lat,sim.lon,dispatch[groundAirport]));
  // Live aircraft update + altitude-based auto-follow & auto-zoom
  useEffect(() => {
    if (acMarkerRef.current) {
      acMarkerRef.current.getElement().style.display=canFollow?"":"none";
      if(canFollow) acMarkerRef.current.setLngLat([sim.lon, sim.lat]);
      acMarkerRef.current.getElement().classList.toggle("map-recorded-unoriented",recorded&&sim.metric_availability?.heading_true===false);
      if(Number.isFinite(sim.heading_true)) acMarkerRef.current.setRotation(sim.heading_true);
    }

    const map = mapRef.current;
    if (!map) return;

    if (followPlane && canFollow && !map.isZooming() && !map.isRotating()) {
      const zoom=manualZoom.current?map.getZoom():surfaceIcao?17:recorded?8:zoomForAltitude(sim);
      const center=map.getCenter();
      if(center.lng!==sim.lon || center.lat!==sim.lat || zoom!==map.getZoom()){
        map.jumpTo({center:[sim.lon,sim.lat],zoom});
      }
    }

    if (!map.isStyleLoaded()) return;
    const trackSource = map.getSource("flown-track") as maplibregl.GeoJSONSource | undefined;
    if (trackSource) {
      trackSource.setData({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: unwrapCoordinates(trackCoords) },
      });
    }
  }, [sim.lat, sim.lon, sim.heading_true, sim.altitude_msl_ft, sim.altitude_agl_ft, sim.on_ground, sim.connected, groundAirport, followPlane, canFollow, surfaceIcao, weatherMap, trackCoords]);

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
  }, [showRadar, radarUrl, mapDark, cartoKey, efbMode,weatherMap]);

  // Poll live company (VA) traffic every 30s when Company Traffic is enabled
  useEffect(() => {
    if (!showTraffic || !apiBaseUrl) {
      setTraffic([]);
      return;
    }
    let cancelled = false;
    const load = () => {
      void fetchCompanyTraffic(apiBaseUrl, apiKey, {callsigns:[dispatch.callsign,dispatch.flight_number],pilotId:ownPilotId,pirepId:ownPirepId}).then((list) => {
        if (!cancelled) setTraffic(list);
      });
    };
    load();
    const id = window.setInterval(load, 30000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [showTraffic, apiBaseUrl, apiKey, dispatch.callsign,dispatch.flight_number,ownPilotId,ownPirepId]);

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
  }, [traffic, showTraffic, mapDark,weatherMap]);

  return (
    <div className={`map-card ${efbMode ? "efb-map-full" : ""}`} data-map-theme={mapDark ? "dark" : "light"}>
      <div ref={containerRef} className="map-canvas" />
      {mapNotice&&<div className="map-load-notice" role="status"><span>{mapNotice}</span><button type="button" className="map-pill-btn" onClick={()=>setRetryMap(v=>v+1)}>Retry map</button></div>}
      {surfaceIcao?<AirportGroundOverlay span={sim.wingspan_m} contacts={sim.ground_contacts} onFit={()=>setFollowPlane(false)} position={positionKnown && sim.on_ground?[sim.lon,sim.lat]:null} key={workspaceKey+":"+surfaceIcao} inbound={surfaceIcao===dispatch.arrival.icao} workspaceKey={planned?workspaceKey:undefined} taxiView={planned?taxiView:null} provided={otherIcao?(otherLayout?.icao===otherIcao?otherLayout:null):ground?.[surfaceIcao]} map={weatherMap} icao={surfaceIcao} apiBase={apiBaseUrl} apiKey={apiKey} dark={mapDark}/>:false}

      <RouteLayers workspaceKey={workspaceKey} basemap={pmtilesUrl?"PMTiles archive":"OpenFreeMap · OpenStreetMap"} desktop={desktopNav} live={sim.connected&&sim.simulator.toLowerCase().includes("msfs")} icao={surfaceIcao??undefined} map={weatherMap} dispatch={dispatch} airports={airacAirports} dark={mapDark}/>
      <div className="map-controls-left">{!recorded&&<button type="button" className={`map-pill-btn ${showWeather?'active':''}`} aria-expanded={showWeather} onClick={()=>setShowWeather(v=>!v)}>Weather layers</button>}
        <button
          type="button"
          className={`map-pill-btn ${followPlane ? "active" : ""}`}
          aria-pressed={followPlane}
          disabled={!positionKnown&&!followPlane}
          title={!positionKnown?"Waiting for a position in this map area":"Drag to stop following. Zoom to keep your preferred scale."}
                    onClick={() => {
            if(!followPlane && desktopNav && groundAirport && onGroundChange){clearingGroundForFollow.current=true;onGroundChange(null);}
            manualZoom.current=false;setFollowPlane(!followPlane);
          }}
        >
          {followPlane&&!canFollow?"Follow paused":followPlane ? recorded?"Following recorded position":"Following aircraft" : recorded?"Follow recorded position":"Follow aircraft"}
        </button>
        {efbMode && (
          <button type="button" className="map-pill-btn" onClick={fitWholeRoute}>
            {recorded?"Fit recorded track":"Fit Route"}
          </button>
        )}
        {!recorded&&<><button
          type="button"
          className={`map-pill-btn ${showRadar ? "active" : ""}`}
          aria-pressed={showRadar}
          onClick={() => setShowRadar((r) => !r)}
        >
          {showRadar ? (radarUrl ? "WX Radar" : "WX Radar…") : "WX Radar"}
        </button>
        {apiBaseUrl && <button
          type="button"
          className={`map-pill-btn ${showTraffic ? "active" : ""}`}
          aria-pressed={showTraffic}
          onClick={() => setShowTraffic((t) => !t)}
        >
          Company{showTraffic && traffic.length > 0 ? ` (${traffic.length})` : ""}
        </button>}</>}
        <button
          type="button"
          className="map-pill-btn"
          aria-label={mapDark ? "Switch to light basemap" : "Switch to dark basemap"}
          onClick={() => setMapDark((d) => !d)}
        >
          {mapDark ? "Dark" : "Light"}
        </button>
      </div>{!recorded&&<MapWeather dispatch={dispatch} airports={airacAirports} dark={mapDark} map={weatherMap} open={showWeather} onClose={()=>setShowWeather(false)}/>}
    </div>
  );
}
