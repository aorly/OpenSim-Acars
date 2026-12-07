# Significant weather on the map

Open the map's SIGMET / SIGWX control. Layers are off until selected. Closing the weather panel retains enabled overlays; leaving the map stops its polling.

- SIGMETs: AWC /api/data/sigmet GeoJSON combines domestic and international reports. Expired, future and missing-validity reports are omitted. Reporting coverage varies; an empty map is not a statement that weather is clear.
- AIRMETs: Alaska /api/data/airmet plus CONUS /api/data/gairmet. This is US/Alaska coverage, not global AIRMET coverage. G-AIRMETs use the nearest available forecast valid time within three hours, not the union of every forecast timestep. The panel names this restriction and the forecast time.
- High-level SIGWX: public GeoJSON used by AWC's own SIGWX viewer, including CB outlines, turbulence, icing, jet lines, tropopause and selected TC/volcanic/radiation features. Select T+06 through T+48 in three-hour steps. Model cycle, forecast validity and retrieval time remain distinct. The latest candidate cycle is computed with the same six-hour publication delay used in the public viewer. These public site-product paths are not a contracted API; individual missing components produce a partial-data notice, total failure is unavailable. WIFS/SADIS machine access is a separate authenticated service and no credentials are embedded here.

Click geometry for hazard, available vertical bounds/other source values, validity and raw advisory text when present. Source strings are rendered as text, never injected as HTML. Longitude sequences are unwrapped across the dateline. No artificial weather, inferred ILS, runway performance or scoring is generated from these products.

Advisories are cached and refreshed at five-minute intervals while enabled. SIGWX files are cached for 30 minutes per cycle/forecast step. Refresh checks respect this cache. Browser development uses a fixed-host Vite proxy because AWC does not expose a browser CORS header; packaged Windows uses the existing native HTTP reader without the airline API key. Generic browser production may be blocked by CORS and must display unavailable rather than an empty success.

Sources:
- https://aviationweather.gov/data/api/
- https://aviationweather.gov/data/schema/openapi.yaml
- https://aviationweather.gov/sigwx/
- https://aviationweather.gov/wifs/users_guide/

Live development probes confirmed all three advisory endpoints and a published SIGWX forecast. Unit fixtures, theme/recreated-map and failure-state checks supplement this; simulator use remains separate from real aviation briefing.

## Release validation

Version 0.2.8: live browser proxy loaded SIGMET, Alaska/CONUS AIRMET and all eight selected SIGWX feature families. Light/dark map recreation, forecast selection, compact panel scrolling and raw-detail popups were checked with the demo route; no real flight was started. Forty-eight Node checks pass locally (including seven significant-weather cases); the design detector returned no findings. The source endpoint probes confirmed the current AWC schema and published SIGWX paths. Native and public release artifacts are checked during publication.

Internal design/incident worklogs and generated schemas were untracked with local copies retained. They remain in Git history; this cleanup does not rewrite history. Public guides, contributor design context, tests and required licenses remain tracked.

## Wind barbs

Weather layers includes an opt-in wind-barb grid: 25 forecast sample requests batched in one HTTP call for the visible area. Pan then choose Update area; panning never fires weather requests. No airline credentials are sent. Responses are cached for 30 minutes per area/level/valid time; failed requests can be retried. Leaving the map removes markers. Closing the panel keeps them visible, including when switching map themes.

Source: NOAA GFS global forecasts via https://open-meteo.com/en/docs (CC BY 4.0). The public API permits non-commercial use and has usage limits; commercial distribution needs an appropriate provider agreement. No paid service or key is configured. This is model forecast weather, not MSFS weather or an observation. Available levels: surface 10 m AGL and 850/700/500/300/250/200 hPa. Displayed heights are approximate pressure-level heights. Below-terrain pressure levels and invalid/missing samples are omitted; partial coverage is named. Forecast valid UTC and actual retrieval UTC remain visible. Choose nearest hour, +3/+6/+12/+24 hours; this does not change SIGWX's separate forecast selection.

Standard symbols use 5-knot half barbs, 10-knot full barbs and 50-knot pennants, rounded to the nearest 5 kt; under 2.5 kt is a calm circle. The shaft points toward the true direction the wind comes from, rotates with map bearing, and southern-hemisphere feathers are mirrored. Select a barb to read the unrounded-to-5 speed, true direction, level and validity. This layer has no simulator control or flight-scoring effects.
