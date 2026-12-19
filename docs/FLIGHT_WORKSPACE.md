# Local flight workspace

Unreleased additions: no server deployment is needed.

## Offline packs

The archive icon opens packs, including before sign-in. Choose a dispatched flight and save its pack. This copies supplied OFP text, route and already available METAR/TAF reports; it never waits for a weather request. Refresh weather in the briefing before updating the saved pack when a newer report is wanted. Missing information is labelled, and saved weather retains original retrieval and observation times.

Attach PDF, PNG or JPEG files: 10 files / 10 MB per file / 30 MB total per pack. File signatures are checked. IndexedDB stores documents as blobs, with one atomic write per pack. Existing packs survive failed writes. Viewing requires no airline login; all packs stored under this Windows/browser profile are accessible locally before login. API keys and connection objects are excluded. This does not download map tiles or subscription charts.

## Checklists

See CHECKLISTS.md. Saved manual confirmations are local workflow aids, not submitted records. Unknown/disconnected auto readings never become checked through persistence. There is no speech feature.

## Clearance card

The notebook icon opens a per-flight card. It follows departure (boarding and takeoff), taxi out (including pushback), en route (climb and cruise), arrival (descent through landing), go-around and taxi in (including shutdown). Each stage has separate saved instructions and notes. Select another stage to review it, then choose Follow phase to resume. Each edit saves locally on the current device. Focus holds the stage while typing. Incomplete values reopen as drafts and the previous valid targets remain active. Previous notes holds the original unassigned record. Only the live stage compares saved targets with simulator readings. Save altitude (indicated feet or STD FL), magnetic heading, IAS, octal squawk, COM1, runway and notes. Comparison tolerances are 200 ft, 5 degrees, 10 kt and 0.005 MHz; these are informational UI tolerances, not airline/ATC rules. FL comparisons require a measured STD reference. Missing magnetic/indicated readings are marked unavailable, never replaced with true heading or true altitude. The card sends no ATC messages and never operates simulator controls.

Use plan copies only empty fields from the selected flight plan into a draft. It offers departure runway and SID, taxi-out runway, en-route cruise level, or arrival runway and STAR. Direct-to and approach remain manual selections. Copied fields also autosave.

The optional authenticated GET /api/v1/acars/airac/clearance endpoint in OpenSimAcarsServer accepts icao and an optional fix prefix. Deploy the updated BootstrapController and OpenSimAcarsServerServiceProvider together and refresh cached routes. The procedure list uses AiracManager station data for the selected airport and includes runway-independent entries. Direct-to includes route fixes and up to 20 prefix matches per waypoint, VOR and NDB table. Check the cycle and coordinates before choosing duplicate identifiers. Older servers still support plan suggestions and manual entry.

Taxi out and Taxi in use the recorded ground layout for the corresponding airport. The source may be simulator scenery without an AIRAC cycle. Select a stand from the list or enter it manually. Add taxiways in order or use the suggested connected path to fill the route draft. Taxi out uses the current ground position or a selected stand and ends near the runway threshold. Taxi in uses the live ground position and a selected stand. Yellow and green mark the start and end. The route follows shared path vertices and excludes jumps between disconnected paths. It does not evaluate directional restrictions, runway crossings, holding points, closures or aircraft clearance. Never treat it as an ATC instruction. Use route stores the taxiway sequence and starting point. Show taxi route on map opens the corresponding airport with a solid cyan line. Preview suggestion on map shows a dashed line without replacing the entered route. Tap the route label to fit it. Manual routes must match connected paths in the entered order. The LAN browser loads airport paths separately from telemetry via /api/ground without an airline key.

## Updates and verification

Storage keys/database are versioned independently from the application version and retain data through normal updates under the same application identity. They are scoped by airline, pilot, demo/live identity, flight/bid and tail. Switching tail intentionally starts a separate workspace. Storage errors remain visible; clearing application/browser data removes local packs and progress.

Run Node tests, the production build and Rust library tests. Check EFB and 560 x 840 compact modes, both themes, reload/restoration and before-login access using demo data. Real-aircraft telemetry still requires a simulator test. Publication needs explicit owner instruction.

## Approach workspace

Open Approach from the EFB Flight/Map toolbar or Approach workspace in compact mode. Select a supplied landing runway; the OFP runway is labelled as a planning choice. Valid AIRAC endpoints define runway-relative along/cross-track position. The local calculation wraps the antimeridian, rejects invalid/very short runway geometry and polar coordinates, and hides positions farther than 30 NM. The diagram spans 10 NM before the threshold. Off-screen aircraft are labelled, never clamped onto the centerline. Runway width is symbolic, not a measured width or a localizer/glideslope indication.

Wind components use simulator wind direction and true runway bearing. No METAR/magnetic-heading mixture or inferred aircraft wind limit is used. Missing/disconnected readings stay unavailable. Aircraft configuration shows raw measured states, with gear labelled as handle selection and autobrake as a raw aircraft-specific value. The demo runway is explicitly synthetic.

## Landing review

Available through Landing review after touchdown, in Flight Log and on the successful filing receipt. The receipt no longer dismisses itself after six seconds. The review identifies recorded positives, recorded concerns and missing measurements. The existing ACARS approach gates only screen bank and descent rate; they are not full stable-approach assessments. No landing-quality threshold or airline policy is invented. The current landing record does not identify whether rate came from a native touchdown value or the last airborne sample; coaching explicitly discloses that limit. The successful receipt retains the full website debrief link; before filing, use the local log for context.

## Support package

Settings → App & support → Export support package writes one JSON file to the platform Downloads folder (browser preview uses a standard download). It includes app version, profile ID, simulator/connection health, selected availability flags, bounded sample counts and up to 100 structured session events / 50 rule summaries. Error text is classified into a small category, never copied. Timestamps are canonical UTC. Rule names/context, raw L-Vars, URLs, credentials, pilot identity, locations, cockpit messages, raw flight journals and local paths are excluded through an explicit allowlist. It is not a raw console log or crash dump. Nothing is uploaded automatically.

The native export uses a fixed generated filename, a 512 KB limit, JSON schema check and exclusive create. It cannot accept a caller-selected file path or overwrite an existing file. Update and recording guards are unchanged.

## 0.2.10 regression fixes — unreleased

The owner's ENZV → EGNX saved recording contained no OFP/route/loadsheet, while the read-only authenticated airline API returned the same flight with a complete OFP, loadsheet and 15 waypoints. The client had loaded dispatch before plan generation, stopped polling once any booking existed and disallowed document refresh during tracking. No server data or current recording was changed during diagnosis.

Incomplete dispatched plans now recheck every 30 seconds while visible. An active refresh requires the same flight ID, bid ID, aircraft ID and departure/arrival. It never replaces an existing OFP with another ID, changes tracking identity, restarts the engine or files/cancels a report. A newly supplied OFP can fill a previously empty snapshot; same-OFP partial records only gain missing fields. Existing runtime tracking/scoring state remains unchanged. Explicit Refresh flight plan is available during tracking under those guards.

Map construction now uses an inline key-free vector style and installs route overlays on style readiness rather than waiting for every external tile. Source/graphics errors surface a retry action. Own company markers are filtered using authenticated pilot/report identity plus both ATC and scheduled callsigns; other pilots at the same coordinates are retained.

Tests cover late-plan refresh, rejected flight/tail/OFP switches, transient empty responses, own-flight traffic and actual MapLibre style validation. Native/user flight was not restarted. Browser visual verification was unavailable during this regression pass because the browser connection timed out.

## MapLibre v6 worker packaging correction

The earlier map loading change did not fix the missing renderer worker. MapLibre v6 ships a separate maplibre-gl-worker.mjs and its runtime sibling URL cannot be inferred after Vite bundles the main module. The old production output contained no worker asset. That prevents vector tiles AND GeoJSON route lines from being processed, while DOM waypoint labels still appear over the empty canvas.

FlightMap now imports maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url and calls setWorkerUrl before constructing a map, following https://maplibre.org/maplibre-gl-js/docs/. The emitted self-contained worker is about 556 KB and is embedded in the native build alongside the app assets. No CDN worker, API key, CSP weakening or new dependency is required.

npm run build now runs tests/map-worker-build.check.mjs after Vite. It checks the real artifact and main-bundle reference, rejects HTML fallback content, evaluates the worker in a worker-shaped environment and verifies that the real message listener is registered. This complements source/unit tests; it does not replace Windows UI rendering acceptance. Map error messages no longer assert a rendered route and strip query strings from resource URLs.

Windows acceptance completed on 7 December 2026 using the signed-build executable under src-tauri/target/settings/release. An isolated WebView2 user-data folder and separate process-local APPDATA were used, so no pilot credentials, active flight journal or normal settings were read/changed by the test instance. The unauthenticated demo showed the vector basemap, planned route, SID/STAR overlays and dashed alternate in both dark and light map modes. No tracking was started and no airline report was sent. The test instance was closed afterward. The production worker artifact check and 91 source/unit tests pass; installer remains local and unpublished.

## EFB chrome reduction — 7 December 2026

The main window and tablet mode are now 1280 × 840 logical pixels. A single 48px app header holds pilot/AIRAC, flight identity and actual simulator/tracking state. Removed the duplicate 48px EFB strip and main-EFB footer. The dock uses horizontal icon/label buttons in a 48px row, and Map toolbar is 48px. This recovers about 120px of chrome plus 60px from the larger window, about 180px extra vertical working room at the defaults. Compact 560 × 840 and mini 560 × 128 dimensions are retained.

The native Windows overview and populated EGNX–LSGG map were observed at the new size with a readable single header, route/profile and short bottom navigation. The user was actively operating that window, so no theme/window-mode changes, flight actions or app shutdown were forced for additional QA. Compact/mini and alternate-theme behavior are not claimed as manually rechecked in this pass. Production build/worker check, 91 Node cases, 12 Rust library cases, detector and whitespace checks pass. The signed installer remains local; no publication is authorized by this UI request.


## Ground context and connection health — 7 December 2026

Local, unpublished follow-up to the compact EFB frame:

- Map area selector: full flight route, departure ground, arrival ground. Airport views fit valid dispatch runway endpoints, with an airport-position fallback. Existing runway overlays and available OpenMapTiles aeroways remain separate sources. Own position is hidden when disconnected, invalid, or more than 8 NM from the selected airport. Fit Route exits ground mode.
- Ground view is a reference map, **not an airport chart or cleared taxi route**. The client AIRAC pack contains airport locations, not taxiway/stand geometry. Basemap coverage varies. No stand positions, named taxi instructions or turn guidance are invented. A future authenticated ground-geometry API is still needed for authoritative stand/taxi diagrams.
- The first dock shortcut follows the measured flight phase: departure ground during preparation/taxi-out, destination briefing airborne, existing arrival setup during descent/approach/go-around/landing, arrival ground after landing. It never switches the pilot's tab automatically. Existing phase-matched checklists remain available.
- Connections opens a keyboard-accessible, non-modal panel for simulator sample freshness (10-second stale threshold), reported aircraft profile/L-Var transport, last successful dispatch contact, saved weather retrieval/import times and basemap tile receipt. It does not claim that one successful tile proves full coverage or that imported weather proves a live weather connection. Dispatch failures preserve the last successful contact. Basemap tile readiness ignores route GeoJSON events; a 25-second wait without tiles reports a map issue.
- Site, weather and map have separate retries. Simulator polling already retries automatically; the panel does not restart a bridge or alter an active recording. Weather observation timestamps remain in Briefing.

Verification: 94 source tests pass, including phase selection, timestamp validation, missing/remote airport positions and dateline proximity. Production build passes, including the emitted MapLibre worker check. UI detector reports no findings. The synthetic fixture at `tests/preview/workspace-tools.html` is available for further visual checks. An isolated browser accessibility inspection confirmed the dock controls; complete screenshots/interactions could not be verified while the simulator occupied the foreground. The running ACARS executable was not replaced or stopped. No new installer, tag or release was published.


## Local replay and briefing revisions — 7 December 2026

### Recorded flight review

Open the history icon, Flight Log → Replay recorded flight, or the successful filing receipt. A local replay snapshots existing recording checkpoints when opened; it never pauses, starts, cancels, files or rewinds the actual flight. Close and reopen to include newer samples while tracking. This is available for the current flight, including a resumed journal and the receipt until returning to dispatch; it is not a permanent local logbook.

The viewer combines the 5-second whole-flight samples with denser departure/approach samples using each segment's UTC origin. Denser samples take precedence at matching times. Play/pause, 1×/10×/30×/60× speeds, a sample slider and event jumps synchronize recorded map position, true altitude, groundspeed, gear-handle selection, flap percentage and fuel. Unknown fields remain “Not recorded.” Missing heading uses a directionless position dot. No present simulator state is substituted for missing history. Event jumps use the sample at or before the event; only events inside the recording window are selectable.

Profile lines break at missing values and gaps over 15 seconds. The altitude and speed scales are labelled separately. Recorded map links connect positions and are not proof of the track during gaps. The green line shows the complete recorded track; Fit recorded track frames those positions rather than the filed route. Base tiles need internet; profiles/events are local. Live weather and company traffic controls are omitted from replay. The source recording and upload format are unchanged.

### SimBrief review

Visible authenticated sessions check an incomplete briefing every 30 seconds and a complete dispatch every 60 seconds. Manual Refresh flight plan uses the same revision path. Changes to an existing selected OFP's ID, route, departure/arrival runway, SID/STAR, cruise, alternate, block/trip/reserve fuel, planned departure, resolved waypoint geometry/planning values or existing OFP text create a review notice. The comparison shows selected and incoming values. Weather-only updates and filling previously absent fields of the same OFP do not create false revision prompts.

Keep selected plan leaves it unchanged for this app session and suppresses that exact incoming revision. Accept revision rechecks flight, bid, aircraft, route identity and selected snapshot. Active recordings and stale comparisons cannot accept replacements. The earlier active-recording hydration guard still only fills missing fields for the same OFP. Switching account clears pending reviews and replay; late manual responses from another account are ignored. No website mutation is performed by accepting the already-generated plan locally.

Validation: 101 Node tests and the production TypeScript/Vite build pass, including the actual bundled-worker check. New regression coverage includes same-ID plan changes, units, missing-plan hydration, active/stale acceptance rejection, mixed trace clocks, dense samples, missing/invalid data and chart gaps. Synthetic in-app-browser checks verified event/sample/readings synchronization, play/pause progression, disabled acceptance during active recording, light/dark contrast, map sizing and the 560px compact layout. Fixture: `tests/preview/replay-revision.html`. UI detector found no issues. Native simulator-flight acceptance and a new installer build remain unperformed; the running ACARS executable was not replaced. No release or tag was published.


## Recorded airport ground feed — 0.2.11

Ground area selection lazily reads `GET <configured ACARS API>/stand?icao=XXXX&layout=1` with the existing pilot API key. The optional query extends the existing stand endpoint, retaining old nearest-stand behavior and cached route compatibility. A compatible server returns airport identity, source provider/cycle/load date, and bounded GeoJSON layers: runways, taxiways, stands, helipads and aprons. No chart provider credentials or server file paths are projected. Servers without the extension retain the normal basemap and dispatch runways, with an explicit unavailable/retry state.

The site implementation reuses AiracGroundLayoutService and its selected scenery/navigation sources. The client validates airport identity, feature types, coordinates, closed apron rings and response/feature limits. Invalid features are omitted, markup is rendered as literal text, and stale responses are ignored on airport changes. Layer switches, source metadata and Fit airport geometry are available in the map. Source geometry can differ from installed simulator scenery; it is not a taxi clearance or automatic taxi routing. Up to 80 visible source labels appear above zoom 13. Basemap availability does not gate the airport overlay once the route style is ready. Missing position remains hidden.

Verification: 105 Node source tests, bundled-worker check, production build and 12 native tests. Website extension: isolated PHP 8.3 tests pass (2 tests / 34 assertions), including API authentication, airport validation, bounded actual-source geometry and private/no-store caching. Synthetic browser checks verified source labels, layer controls, both themes, map framing and literal markup names. Read-only live dispatch check returned a complete OFP, route, loadsheet and 30 waypoints. No live flight was started, filed or restarted. Website installation and real-simulator acceptance are separate from these checks.
