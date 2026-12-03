# Changelog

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
