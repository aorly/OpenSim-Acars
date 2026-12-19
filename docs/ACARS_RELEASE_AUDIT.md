# OpenSim ACARS 0.3.2 preview audit

All nine implementation batches have code. The original ten feature groups still have gaps. This is a local Windows build for testing. Hold publication until the checks below are completed.

| Batch | Original request | In the preview | Remaining scope and dependencies |
| --- | --- | --- | --- |
| 1 | 8 · Reliability | Simulator polling and reconnect, recovery checkpoints, frozen upload, safe retries on supported servers, duplicate receipt protection, local archive of ten, diagnostic export. | One pending filing at a time. One upload carries the datasets. No independent progress bars or general multi-flight queue. Standard phpVMS confirms a summary only. Detailed verification needs server counts. |
| 2 | 1 · Workspace | Flight stage changes the main readings and suggested actions. Preflight readiness, departure configuration and wind, cruise progress, arrival and submission have contextual controls. | Booking, taxi map and clearance screens remain pilot-selected. The app does not open every proposed panel automatically. |
| 2 | 2 · Performance | Fuel burn and forecast, planned comparisons, estimated landing weight, ETA, actual and planned profile, descent prediction and approach checks when data permits. | Estimates depend on sample quality and the plan. Generic stability checks do not cover all type-specific operational limits. |
| 3 | 5 · Aircraft | Compatibility view, aircraft profiles and checklist mappings for Fenix, FBW, PMDG, iniBuilds and A220, with generic simulator readings. | Readable systems vary by installation. Complete proprietary MCDU, FMS and SDK access is absent. Verify individual switches in each add-on. |
| 4 | 3 · Airport operations | Airport detection, follow and ground transitions, remaining taxi distance, highlighted turns, nearby traffic and stand filtering when supplied. | Compatibility uses span and stand diameter. Undetected traffic can leave occupancy unknown. Hold warnings use a selected point within 100 m. Automatic runway conflict detection remains open. |
| 5 | 4 · Communications | Opt-in reception, message history and notifications, reviewed CPDLC replies, departure and oceanic telex drafts, network lookup for ATIS, weather and company templates. | No full clearance negotiation or FMS insertion. Company templates lack an integrated airline inbox. Automatic ATIS lookup uses profile network IDs. The top bar uses a VATSIM callsign check. |
| 6 | 9 · Booking | Recommendation filters, station availability, route map, positioning quotes, missions and journeys, up to 12 planned legs per session, airline SimBrief window and dispatch refresh. | Individual reservations. Positioning prices and supplied bonuses only. Full trip cost and reward estimates remain open. Photos require a configured airline service. Verify deployed endpoints, credentials and embedded sign-in. |
| 7 | 6 · Cabin | Boarding and deboarding with GSX, visual events, sign coverage, estimated rough-air time, simulated service after 20 smooth minutes and class feedback. | Cabin classes are manually set per aircraft locally. No automatic class manifest. Rough air uses G-force and feedback is simulated. Missing data must stay unknown. |
| 8 | 7 · Debrief | Replay, synchronized charts, departure and arrival, rollout and runway offsets, fuel comparison, cabin feedback, timed deductions, go-around separation and previous matching flight comparison. Full report link where available. | Runway geometry, recording details and comparison history must exist. Older recordings may lack attempt boundaries. Comparison is limited to the latest matching route and aircraft type. |
| 9 | 10 · Visual design | Folding rail, phase action bar, stage transitions, keyboard chart selection, reduced motion, night dimming and responsive tablet layouts. | Browser checks cover representative flows. Physical tablet and all simulator display scales remain unverified. |

## Fixes during the audit

- Standard filing validates the returned report ID and filed state, preserves the local archive and no longer invents a perfect score. Detailed submissions retain stricter receipt checks. Recovery guards service changes and stale checkpoint fallback. Demo flights use unique IDs.
- Missing simulator readings no longer trigger several false penalties or stability conclusions. Forecasts reject invalid inputs. Ground operations reject malformed positions.
- Communications discard stale poll and weather results after a session change. Booking blocks overlapping operations and mismatched or expired quotes. A failed refresh after travel is separate from transaction failure.
- Corrected photo fallback, boarding counters and unsupported cabin service comments. Bootstrap now reports the package version.

## Evidence

- 178 Node tests passed, including mocked standard phpVMS filing, wrong IDs, incomplete states and independent demo IDs.
- 23 native tests passed. Five installation-dependent checks were ignored and the Windows credential-store round trip was excluded.
- Six isolated browser scenarios passed across three widths. They exercised ground guidance, simulated communications, booking, cabin, replay and the tablet shell. No external transmissions.
- Isolated phpVMS and MySQL checks passed for scheduled and free-route booking, missions, journeys, jumpseat, transfers and repeated receipt requests. No live confirmations.
- TypeScript, Vite, the packaged map-worker check and the optimized Windows preview build passed. Large bundle, mixed imports and unused native decoder warnings remain.

## Before publishing

1. Include the new source and test files in the release tree. Verify the airline booking preview, imagery, SimBrief and detailed receipt endpoints against the deployed module versions.
2. Run a simulator flight with a supported add-on and GSX. Check phase changes, switches, taxi guidance, approach, go-around, shutdown and debrief against the log. Repeat with generic telemetry and the other supported simulators before claiming parity.
3. On an isolated account, interrupt tracking, reconnect the simulator and interrupt a submission after server acceptance. Confirm one report, a recoverable local archive and matching server counts. Verify credentials and physical tablet pairing.
4. Verify network reception with a controlled test station. Keep transmissions under explicit pilot control. Exercise a signed installation and upgrade with existing settings before distributing.
