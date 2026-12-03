# OpenSim ACARS — EFB design review and implementation plan

2 December 2026. Target: H:/jgo-acars. Main EFB plus an independent compact companion.

## Confirmed direction

The main app is now an EFB-sized workspace, superseding the earlier requirement to make the entire app 560 × 840. Compact mode remains a separate companion; mini mode remains available. Use a restrained native application aesthetic: clear route identity, predictable navigation, large touch targets, neutral surfaces, purple for actions, and semantic colors for actual conditions. Avoid cockpit decoration, ornamental gauges, glass effects and unnecessary animation.

## Review of the running layout

The running EFB was inspected during a real LPPR → LFML flight in descent. Only navigation was used; no real flight was started, cancelled or filed. The header repeated Mini/Compact controls already available in the global toolbar. Summary shortcuts repeated Map and Checklist destinations in the bottom navigation. Flight, schedule, loadsheet and fuel cards had similar visual weight, with substantial empty space beneath them. A prominent live score competed with the flight itself. The summary did not expose a concise live altitude/groundspeed/vertical-speed reading. The summary's percentage used direct airport distance rather than along-route distance; it should not imply actual route completion.

## Real reference products

These are references for interaction and hierarchy, not licensed assets to copy or proof that this simulator client is a certified EFB.

| Reference | Verified source | Useful pattern for this app |
| --- | --- | --- |
| ForeFlight Mobile | https://www.foreflight.com/products/foreflight-mobile/ | Maps, procedures, airport diagrams and layers in one coherent workspace. Keep map navigation and context together. |
| Lufthansa Systems Lido mPilot | https://www.lhsystems.com/solutions/pilot-applications/lido-mpilot | Integrated navigation/briefing workflow. Give map context and selected operational information stable positions. |
| FlyByWire flyPad | https://docs.flybywiresim.com/aircraft/common/flypados3/dashboard/ | Weather, pinned charts and phase-specific checklist access. Surface useful tasks for the current phase without silently moving the user's page. |
| TFDi smartCARS 3 | https://docs.tfdidesign.com/smartcars/user-guide/plugins/flight-tracking | Explicit flight tracking and recovery flows. Make recording, interrupted-flight recovery and submission state unambiguous. |

## Implemented first pass

- EFB route is visually dominant, with aircraft and planned UTC schedule grouped beside it.
- Start/finish actions lead the overview; redundant map/checklist shortcuts are removed. Global window controls remain in the app header.
- Live score removed from the persistent EFB strip; the existing log still retains score detail.
- A concise altitude/groundspeed/vertical-speed row uses actual connected simulator values; missing readings remain dashes.
- Loadsheet and fuel plan are separate, closed-by-default disclosures. All existing planning fields remain accessible.
- Direct distance explicitly labelled, with no misleading route-completion percentage in the summary.
- Readiness details now use a keyboard-operable button with expanded state.
- Bottom navigation uses normal-case labels, consistent spacing and a selected-page indicator. Motion is brief and respects reduced motion.

## Next bulk changes

### A. Shared EFB shell and flight state

Consolidate remaining global map/mode controls, preserving all modes. Keep a single route strip across Flight, Briefing, Map, Checklist and Log. Recording state must distinguish simulator connection, active local recording, queued upload and server receipt. Keep one dominant next action, with destructive controls separated and confirmed. Hide a legacy map toggle only after verifying which view it still affects.

### B. A useful Flight overview

Use a two-column composition: route/live flight on the left, context panel on the right. Before departure: readiness and departure weather. Airborne: next waypoint, actual route progress and destination conditions. After landing: shutdown/OOOI completion and filing. Preserve manual page selection and disclose the source/freshness of weather. Do not equate imported SimBrief values with live measurements.

### C. Map and vertical profile

Use one contextual inspector for Route / Airports / Radios / Layers, with a collapsible rail. Make the vertical profile collapsible and persist its height preference. Compute aircraft progress by projection onto the resolved route, using recorded waypoint sequence and deviation safeguards. Mark gaps, estimated portions and missing terrain explicitly. Terrain clearance/MORA labels require validated data semantics; do not imply real-world navigation suitability.

### D. Briefing and checklists

Keep departure/destination/alternate selectors stable; separate weather, OFP and communications clearly. Add stale/unavailable/retry states. Checklists need three states: observed, manually confirmed, and unavailable; absent simulator support must not appear as a failed switch. Review current aircraft-specific checks independently before claiming a universal checklist. Defer performance calculations unless aircraft-specific validated sources exist.

### E. Compact and mini modes

Compact is a dedicated no-scroll flight companion, not a squeezed EFB: primary action first, route, phase, essential readings, next relevant task and optional map. Put lengthy details on dedicated views. Mini exposes flight identity, recording/connection state and expand control, with no destructive one-click actions. Preserve flight session state when changing modes.

### F. Flight log and completion

Create a filterable chronological log with phase changes, pilot/aircraft actions, rules and connection/upload events. Show measured source and timestamp. Distinguish locally saved, uploading, received and rejected. Debrief should explain score changes alongside the corresponding events; completion should link to the site's detailed report after confirmed receipt.

## Validation and release boundary

Check EFB at 1180 × 800 and a narrower tablet width, compact at 560 × 840, both themes, keyboard focus, disconnected and demo active states, disclosures, and mode switching. Preserve existing flight-engine, journal, API and simulator behavior. UI tests must use the demo adapter. Run TypeScript/Vite build and the scoped design detector. Do not replace the running Windows executable during an active flight. The user previously chose to build the Windows executable themselves; frontend build is not verification of the installed binary.

## First-pass verification result

TypeScript/Vite production build passed after the final changes. The scoped design detector returned no findings. The build retains the existing large JavaScript chunk warning (~1.56 MB raw), so lazy loading of map/documents remains a performance follow-up.

Browser demo checked at 1180 × 800: active Flight overview has 598 px clientHeight and 598 px scrollHeight, with no horizontal overflow. Both light and dark presentations and the loadsheet disclosure were exercised. EFB at 820 × 800 has no horizontal overflow; navigation buttons measure 55 px high. Mode switching preserved the demo session. Compact at 560 × 840 still has a non-scrolling 266 px Flight panel. The running real flight was not started, cancelled or filed; only its Summary and Map views were inspected. Native Windows executable was not rebuilt or replaced.

Recovery baseline: H:/jetsgo portugal/tmp/acars-efb-20261202/baseline/. Source files changed in this pass: src/components/TabletEfbView.tsx and src/styles/tokens.css, plus PRODUCT.md, DESIGN.md and this plan. No new dependency was installed; API adapters, engine, journal and native code were not edited.

## Palette refinement after user review
The first restrained bordered treatment was rejected. Final direction uses the site's #230c93 ultramarine for the route, primary actions and selected navigation; light mode uses white/lavender surfaces and dark mode purple-black/plum surfaces. Borders are removed from EFB panels, navigation, controls and planning disclosures; focus outlines remain. Gold/green/red retain operational meaning. Verified both themes at 1180 × 800: no horizontal overflow, overview fits its 598 px region, and computed border widths on overview cards, toolbar, dock and shortcut buttons are zero. This replaces the earlier bordered styling, not the functional migration plan. Native executable remains unchanged.

## Contextual EFB batch — implemented 2 December 2026

- Overview chooses departure context during preflight/takeoff and destination context once airborne/after landing. It does not navigate away automatically. Clicking the airport opens that airport's METAR briefing.
- Phase-specific next-task text and checklist access remain beside the live readings. Demo readings are explicitly labelled and demo phase advancement is now accessible directly in the EFB.
- Planned schedule and measured OUT/OFF/ON/IN times live in one disclosure with separate labels. Missing measured times say Not recorded.
- Flight strip distinguishes demo, not started, active tracking, simulator paused and waiting for simulator. It does not claim journal durability or server receipt.
- EFB filing/cancellation now use inline confirmations. Filing explicitly warns if IN is missing. This is a presentation safeguard, not a new flight-engine gate. Existing automatic filing behavior and compact actions are unchanged.
- Added submission presentation state around the existing finish operation: sending/waiting for response and failed/no confirmed receipt. No new automatic retries, outbox or upload protocol changes.
- METAR fetch results now identify VATSIM versus saved SimBrief fallback versus unavailable; old entries remain source unspecified. Overview displays UTC observation time and an older-than-90-minute warning. Missing/invalid/distant observations have no freshness claim.
- Global map visibility toggle is shown in compact mode only, where it actually controls map visibility. EFB map remains available through its dock.

Validation: TypeScript/Vite build passed; scoped design detector returned no findings; four focused tests passed for phase mapping and METAR freshness, including UTC month/year transitions and invalid/missing observations. Demo preflight, cruise and descent context, destination briefing selection, recorded-time disclosure, both confirmation prompts and Keep flying were exercised. Light/dark EFB inspected; 820 px tablet view has no horizontal overflow. Compact at 560 × 840 remains non-scrolling (Flight panel clientHeight/scrollHeight both 266 px). EFB overview can scroll when expanded details or demo controls require space. No live flight was started, filed or cancelled, no Hoppie message was sent, and no Windows executable was replaced. Real network failure/submission recovery was not simulated through the browser; this change adds status presentation and does not resolve durable retry work.

Changed files: src/App.tsx, src/components/TabletEfbView.tsx, src/components/flightOverview.ts, src/services/metarService.ts, src/styles/tokens.css and tests/flight-overview.test.mjs. Recovery baseline for pre-existing files: H:/jetsgo portugal/tmp/acars-efb-context-20261202/baseline/. Next substantial batch remains the map inspector/profile and capability-aware checklist states, followed by chronological log/receipt UX.

## Map and Briefing batch — implemented 2 December 2026

Briefing now has a stable airport selector and Weather / Flight plan / Comms sections. Weather opens decoded by default with icon-led wind, visibility, altimeter, sky and temperature/dew-point readings. It retains original/raw METAR access, source and observation time, stale-report indication and forecast availability/retry states. TAF source is stored separately from METAR source; raw-text response is requested explicitly. Browser cross-origin limitations can still prevent live TAF retrieval; saved SimBrief forecast remains the fallback. No live TAF success is claimed from the browser demo.

Flight plan separates the route and imported document, with clipboard success/failure feedback, labelled document search, clear-search control and an explicit matching-lines view. Missing document content has a useful empty state. Dispatch refresh is disabled while tracking to avoid changing the active flight. Comms retains all existing Hoppie controls, adds field names, and says Logon configured rather than Connected when only a logon value is present. No Hoppie message was sent during verification.

Map uses a toolbar plus optional right inspector instead of a permanent left rail. Route, all imported/searchable waypoints, airport briefing links and actual radio values have separate inspector views. No arbitrary 40-waypoint truncation remains. The vertical profile can be collapsed, with its preference remembered. HUD shows dashes when simulator readings are absent. Missing waypoint altitudes now display a profile-unavailable state rather than a misleading flat route. Profile legend distinguishes received terrain and missing terrain, uses theme-aware text/plan colors and hides the aircraft dot when disconnected.

The current source had reverted to CARTO tiles and the browser visibly displayed API KEY REQUIRED. Restored the key-free OpenFreeMap Positron vector source with a local quiet style transform for both themes. Coastlines, boundaries, waterways and airport geometry remain; street/place/POI labels are omitted. Source attribution and filtering metadata are retained. The published integration reference is https://openfreemap.org/quick_start/ . Optional configured PMTiles are preserved; their source schema was checked structurally, not with a real offline pack.

Decoder fixes support mixed/fractional statute-mile visibility and actual wind units. Missing weather/sky information no longer defaults to clear/VFR; derived category remains explicitly labelled. This is a simulator UI decoder, not a certified flight briefing product.

Validation: production TypeScript/Vite build passed; scoped design detector returned no findings; 11 focused tests passed across map style, context/freshness and METAR decoding. Light and dark briefing screenshots were checked at 1180 × 800. At 820 × 800 neither briefing nor map has horizontal page overflow; map inspector is 260 px and leaves a 560 px map. Checked raw/decoded reports, airport selection, source timestamps, missing forecast, missing OFP, route copy, unconfigured Comms, map inspector tabs and profile toggle. The demo has no full OFP document or resolved waypoint list: populated document/search layout and populated waypoint scrolling remain to be checked with a real dispatch after the user's Windows build. Core flight engine, API mutations, native configuration and running executable were not replaced.

Changed files: src/App.tsx (return the existing weather refresh promise), src/components/TabletEfbView.tsx, new src/components/BriefingWeather.tsx, src/components/FlightMap.tsx, src/components/mapStyle.ts, src/components/VerticalProfile.tsx, src/services/metarService.ts, src/styles/tokens.css and tests/metar-decoder.test.mjs. Baseline copies of the pre-existing component/service files are in H:/jetsgo portugal/tmp/acars-map-briefing-20261202/baseline/. No new package was installed. Native build remains for the user.
