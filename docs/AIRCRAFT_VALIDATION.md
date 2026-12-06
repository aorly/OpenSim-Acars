# Aircraft compatibility and cockpit validation

The Preferences → Aircraft connection panel describes the current simulator/profile and live inputs. It does not award points or modify the simulator, flight journal or website.

## Status meanings

- **Live data:** connected simulator telemetry, not demo data. This does not certify every system or aircraft.
- **Read-only companion / MobiFlight fallback:** the actual native transport. Companion freshness is shown separately. Older builds without provenance display “Source not reported”.
- **Profile variables versus GSX:** an active GSX connection cannot stand in for received Fenix/PMDG/etc. switch readings.
- **Configured · flight test pending:** a bundled profile exists. It has not been declared fully flight-tested by the app.
- **Unavailable:** no valid reading, unsupported input or a feature disabled by the profile. Genuine measured OFF is shown as Off. Disabled profile features are excluded from normalization/scoring and action monitoring.

## Local cockpit observations

Expand Review readings & cockpit checks. Compare available values with the cockpit, choose Matches cockpit or Does not match, then Save local checks. Each saved observation retains its measured value, source and UTC observation time. Observations are stored on this device for the exact aircraft title, simulator identifier, selected profile and app version. A different aircraft/profile/version gets a separate check. Missing, disconnected and demo readings cannot be saved as verified. Storage errors are displayed; they never affect the flight.

A saved observation is evidence of one local comparison, not a completed flight test or fleet-wide certification. Do not change controls during a flight just to exercise this checklist.

## Main-aircraft validation ledger

| Aircraft | Configuration and automated checks | Real-aircraft status |
| --- | --- | --- |
| Fenix A319/A320/A321 | Profile match, subscription coverage, missing/OFF handling and recording tests | Fenix A320 title + GSX reception and connection lifecycle were observed; complete switch/flight acceptance pending |
| PMDG 737 | Profile match and missing-input checks | Flight test pending |
| PMDG 777 | Profile match and missing-input checks | Flight test pending |
| iFly 737 MAX | Profile match and missing-input checks | Flight test pending |
| iniBuilds A350 | Profile match and missing-input checks | Flight test pending |
| Synaptic A220 | Profile match and missing-input checks | Flight test pending |
| FlyByWire A320neo | Profile match; mainly standard telemetry | Flight test pending |
| Other MSFS aircraft | Generic tracking fallback; add-on details vary | Validate the actual aircraft before trusting custom system checks |
| X-Plane | Basic UDP telemetry; missing switch data excluded | Custom dataref transport remains unimplemented |
| Bundled FSUIPC profiles | Bundled definitions only | No native FSUIPC provider; not advertised as working integration |

For each real validation session record simulator/add-on version, aircraft title, ACARS version and transport. Confirm connected position/speed/fuel, available profile switches at safe moments, takeoff/landing events, uninterrupted recovery and the submitted website debrief. Compare each approach/landing plot with recorded data. A successful JSON fixture or profile match is not a real-aircraft test.
