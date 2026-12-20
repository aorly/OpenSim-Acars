# Changelog

## 0.3.4-beta.3

- Use the airline's configured cabin classes and capacities for passenger impressions. Manual selection remains available when the airline supplies no layout.
- Improve detection of sustained aircraft shaking and avoid repeated smooth-air messages during brief lulls.
- Remove installed scenery building scans to reduce memory pressure during ground operations. Taxi routing remains available.

## 0.3.4-beta.2

- Preview the route while booking and review positioning costs and next steps before confirming. Change a newly booked scheduled aircraft before planning on supporting airlines.
- Edit SimBrief dispatch fields in ACARS and open the completed briefing automatically. The system browser handles SimBrief authorization.
- Use automatic ground and en-route map selection, arrival weather, fuel comparisons and advisory deviations from the planned route and cruise profile.
- Resume interrupted uploads by recording section on compatible airlines. Keep the local report until the receipt is checked. Support exports include upload progress and attempt counts.
- Requires the updated OpenSimAcars airline module for quick planning, scheduled aircraft changes and resumable uploads. Older modules retain the full planner and single-request filing.


## 0.3.0 — 8 December 2026

- Unified tablet workspace on Windows and in the LAN browser. Pair a tablet using the QR code in settings. Compact and mini modes have been retired.
- Phase-aware ATC notes autosave on each device. Incomplete edits are retained separately from valid targets.
- Use flight plan suggestions and available airport data to select procedures, gates and taxiways. Preview suggested taxi paths or highlight a saved route on the airport map.
- Flight recovery now includes upload receipts and retries. Replay shows recorded evidence for rule events.

Taxi paths are simulator references only. Verify instructions, crossings and restrictions with ATC. Airport coverage depends on the airline server and recorded scenery.

## 0.2.11 — 7 December 2026

- Local recorded-flight replay with synchronized position, altitude/speed profiles, configuration readings and event seeking. Missing measurements remain unavailable.
- Explicit SimBrief revision comparison and acceptance; active recordings retain their selected plan while compatible late documents can fill missing data.
- Departure/arrival ground views with authenticated recorded runway, taxiway, stand, apron and helipad layers where the airline supplies them. Source scenery may differ from the simulator; no cleared taxi routing is generated.
- Phase-aware navigation shortcut and separate simulator/profile/site/weather/map health and recovery actions.


- Reduced the EFB frame to one 48px flight/status header and a 48px horizontal navigation dock; moved AIRAC into the header and removed the duplicate status strip/footer. Slimmed Map toolbar. Enlarged the main window to 1280 × 840 while retaining compact and mini sizes.

- Fixed the actual blank-map rendering failure: explicitly bundles and configures the MapLibre v6 worker with Vite's `?worker&url` import. Missing workers prevented both vector basemap and GeoJSON route processing while DOM waypoint labels still appeared. Production builds now verify the emitted worker is referenced and executable.
- Map errors now show a bounded resource-error detail with URL query strings removed instead of claiming the route is available when it might not have rendered.

- Fixed an empty SimBrief snapshot staying frozen after the website generated the OFP. Incomplete bookings now refresh every 30 seconds; active tracking can load missing data only for the exact same bid, route, aircraft and selected OFP. Existing active plans and recording state are preserved.
- Decoupled planned-route initialization from external basemap loading. The key-free vector style is local, overlays initialize on style readiness, and map errors have an explicit retry action.
- Excluded own company traffic by authenticated pilot/report identity as well as normalized ATC and scheduled callsigns.

- Added a runway-relative approach workspace with supplied-runway selection, true-bearing wind components, measured configuration and explicit missing/off-screen states. Demo runway geometry is synthetic.
- Added immediate landing review in the flight log and successful filing receipt, distinguishing recorded checks from missing data. Receipts stay open until the pilot leaves.
- Added a one-click local JSON support export from Settings, using a strict field allowlist and bounded diagnostic history. Native exports save to Downloads without taking arbitrary paths or overwriting files. No credentials, identity, locations or cockpit messages are included.

- Added local offline flight packs with supplied OFP text, route, saved airport reports and PDF/image attachments. Saving works without a weather request; report observation/retrieval timestamps remain visible. Packs are readable before sign-in.
- Persisted flight/aircraft/account-scoped checklist confirmations and selection across restart/recovery, keeping automatic checks live. No speech or voice interaction.
- Added a saved ATC clearance card for altitude, magnetic heading, IAS, squawk, COM1, runway and notes, with informational simulator comparisons. Added read-only magnetic heading telemetry for MSFS/X-Plane; unavailable values remain unknown.

## 0.2.10 — 2026-12-07

- Expanded map weather with airport TAF/METAR markers, published FAA TFR geometry, individual high-level SIGWX hazard controls and GFS forecast sample fields (cloud cover, visibility, MSL pressure, ISA deviation and vertical air motion). Unsupported cloud-top grids are identified explicitly. Public development proxies do not forward browser credentials and use an app-identifying User-Agent.
- Unified map/profile geometry and corrected spherical aircraft projection, dateline handling, duplicate fixes, route refresh and stale terrain. Added clear off-route distance and responsive profile labels; missing altitude profiles are not synthesized.
- Added distinct SID/STAR overlays from supplied procedure fixes and a dashed alternate route, explicitly marking direct-reference fallback when an alternate routing is unavailable. Checklist autofill now has clearer explanatory text.

- Added JSON checklist definitions for 63 aircraft types with shared normal-flow templates, type-specific overrides, automatic/live-title selection, a manual selector and a generic fallback.
- Replaced one-size-fits-all Airbus assumptions with family-appropriate simulation flows. Unsupported/unknown telemetry cannot verify OFF, and procedural checks remain manual. Manual confirmations are isolated by flight, aircraft and simulator.

## 0.2.9 — 2026-12-07 (withdrawn to draft)

- Added optional map wind barbs from NOAA GFS via Open-Meteo, with surface/upper-air levels, forecast validity, theme-aware symbols, per-point details and manual area refresh. Missing and below-terrain samples are omitted; source and coverage remain explicit.
- Standard Tauri builds now load the protected local update-signing backup through the existing signed-build helper.

## 0.2.8 — 2026-12-06

- Added optional map SIGMET, US/Alaska AIRMET and high-level SIGWX layers with forecast selection, validity/source details, cached retrieval times and visible partial/unavailable states.
- Removed internal worklogs and generated Tauri schemas from Git tracking while retaining local copies, contributor/release documentation and license notices.

- Persisted theme, flight automation, sound, simulator, Discord, scenery path, map/window preferences and remember-key choice across restarts/updates; retained the existing credential and Hoppie storage keys. Added verified URL/API-key changes in Settings, with active/recoverable-flight guards and explicit storage errors.

- Unified Settings, checklists, flight log, sign-in, empty flight and submitted receipt with the borderless EFB design.
- Split Settings into six task-based sections with a sidebar on the full EFB and all sections visible in compact mode. Existing actions, integrations and saved preferences are retained.
- Added recorded OOOI times with explicit missing states to the log, clearer checklist selection, and distinct demo/live/disconnected verification labels. Simulator provider selection is disabled while tracking.

## 0.2.7 — 2026-12-06

- Added mandatory signature and signed-version verification for in-app Windows updates, background downloads, durable package recovery and installation on a safe restart.
- Added native flight-start/install interlocking and conservative saved-recording checks. Pending flights and submissions defer installation; failed downloads can be retried.
- Added update progress, restart and retry controls, plus automatic checks at startup and every six hours.
- Added an aircraft compatibility panel showing the real companion/fallback source, profile versus GSX reception, missing readings and optional local cockpit observations. Profile availability is separate from completed real-flight validation.
- Added signed release automation and an attached MSFS telemetry companion archive.

Install this release manually once when upgrading from v0.2.5 or earlier. Updates are signed for ACARS verification; this is separate from a Windows Authenticode certificate, so Windows reputation prompts may still appear.

## 0.2.5 — 2026-12-03

- Refined the tablet EFB, briefing weather, flight overview and map presentation, including clearer light/dark basemaps and more accurate weather decoding.
- Fixed a Windows crash caused by unloading SimConnect while asynchronous callbacks could still exist. A healthy simulator connection is no longer discarded solely because optional switch telemetry is stale.
- Corrected native SimConnect identifiers and aircraft-title reception; added a separate read-only Community companion that checks 107 requested aircraft/GSX variable names without MobiFlight 1.0.1's first-1,000-variable enumeration limit.
- Unified aircraft-profile state across scoring, action events and recordings. Missing switch readings remain unavailable rather than becoming measured OFF.
- Added schema-2 departure, approach/rollout and whole-flight systems recordings, per-engine readings, true/indicated altitude, raw L-Var changes and measured recording cadence. Current detailed capture normally follows the 250 ms companion poll; this is not a native 10/20 Hz recorder.
- Added serialized durable current/previous checkpoints and retained finish payloads until the website acknowledges detailed-trace storage.
- Added recording, profile, weather, simulator-protocol and compiled-companion compatibility checks before Windows release builds.

### Installation note

For full aircraft-specific switch telemetry, copy the included `opensim-acars-telemetry` package into the active MSFS Community folder and restart the simulator. The package is separate from MobiFlight/FSUIPC and does not replace them. See [companion instructions](msfs-bridge/README.md).

Aircraft-specific live switch verification and a completed new-format production upload remain acceptance checks; the read-only local client/server validation does not replace them. See [telemetry coverage](TELEMETRY.md).
