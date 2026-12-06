# Telemetry contract and continuation notes

Updated 3 December 2026. This describes the current source, not a promise that every simulator/add-on supplies every configured value.

## What the current build records

- Standard MSFS position, motion, systems, environment and radio readings through SimConnect. True MSL and indicated altitude are separate; historical aliases remain compatible.
- 107 configured aircraft/GSX L-Var names. The dedicated read-only Community companion checks each name for existence before reading. MobiFlight remains a fallback; its 1.0.1 enumeration includes only the first 1,000 variables and can therefore miss aircraft switches.
- Aircraft-profile normalization is shared by scoring, action events and recordings. Missing switch readings remain unavailable, never measured OFF. An actual zero is valid.
- Schema 2 retains the original twelve trace columns and extends to forty. Departure/approach/rollout use the existing 250 ms companion poll, normally about 4 Hz. Whole-flight systems use five-second sampling. The submitted segment cadence is measured from timestamps. There is no native 10/20 Hz recorder in this build.
- Trace limits: 3,600 departure, 7,200 approach/landing and 12,000 whole-flight samples; 4,000 raw L-Var change events. Limits produce quality flags. Missing measurements are null.
- Serialized current/previous checkpoints retain recording, normalized state, cooldowns and switch events. Pending finish payloads are frozen and retained until the site acknowledges trace storage. Historical JSONL recovery remains supported.

## Checks already completed

All 20 Node tests and four Rust tests pass locally. Tests include compiled-WASM import safety and real-zero/missing semantics, native/WASM subscription-schema equality, profile normalization, measured cadence, restart recovery, rollout boundaries and wire-format validation. Twelve independent live simulator connection/worker-exit cycles passed after keeping SimConnect resident for the process lifetime. Optional switch-data staleness no longer tears down a healthy simulator connection.

A local saved in-progress flight was restored into the real TypeScript engine in memory. Its generated recording passed the website's actual PHP validator and debrief projector without losing samples/events. This read-only check neither submits the flight nor proves the complete network upload has occurred.

## Next live acceptance check

1. Restart MSFS after installing/updating `opensim-acars-telemetry` in the active Community folder, then load the intended aircraft.
2. Run `cargo run --manifest-path src-tauri/Cargo.toml --example read_only_telemetry -- --require-fenix` for Fenix. It requires the Fenix title and a received Fenix `S_` variable; GSX alone cannot pass.
3. Check actual battery, packs, lights, barometer and spoilers against the cockpit. Do not change switch settings during an active flight merely to exercise a test.
4. Complete and submit a normal flight through ACARS. Confirm its acknowledged trace, measured cadence, departure/approach/whole-flight data and available switch events on the site. Preserve unavailable labels. Do not refile an old report as an upload test.

A bridge status of `ready` means the transport responds. It does not mean every requested aircraft switch exists or that the dedicated companion is loaded. Received names and per-metric availability/source are the evidence. The last inspected local recording contained GSX variables only, so actual Fenix reception and a complete new-format production upload remain unverified.

## Remaining feature work, in order

1. Native buffered higher-frequency recording. Sample independently of the React polling loop, bound the buffer, preserve monotonic timing/backpressure and durable recovery, and report actual cadence. Never advertise 10/20 Hz from a polling target alone.
2. Preserve distinct approach/go-around/landing attempts and their runway references. Keep old schema compatibility and avoid stitching separate approaches into one misleading lateral profile.
3. Add aircraft-verified VAPP/VREF, per-engine fuel flow/EGT and valid ILS/localizer/glideslope measurements. Each field needs a source, units and availability/validity; missing navigation signals must not become zero deviation. Do not add unsupported optional SimVars to the mandatory bulk packet without failure isolation.
4. Extend the separate live-map position contract with COM1, squawk/transponder mode and pause/simulation rate. Detailed post-flight recording and low-rate live tracking are different contracts.
The companion/fallback compatibility panel and aircraft-scoped local cockpit checks are implemented in the local development build after v0.2.5. See docs/AIRCRAFT_VALIDATION.md. They do not complete the outstanding real-aircraft test flights.

## Release guardrails

Build the companion after changing `SUBSCRIBED_LVARS`, then run Node and native tests before packaging. The Windows release workflow now runs both suites before the Tauri release action. The SDK identifier check skips on machines without Microsoft SDK headers; do not describe that skip as SDK validation.

Version 0.2.5 packages this work. The prior locally verified 0.2.4 crash-fix executable SHA256 is `d406348e7970312bec5f360eff33b20d2973dea25a9115b5cc4f1a4ed7e843ac`. Preserve unrelated working-tree UI/Navigraph changes. Do not close an active tracked flight or overwrite its executable to package a new build.

## Local compatibility-panel development after v0.2.5

Preferences → Aircraft connection now distinguishes dedicated companion freshness from MobiFlight fallback, shows expected/received profile variables separately from GSX and lists measured values or specific unavailable reasons. Optional cockpit observations are stored locally per aircraft title, simulator identifier, profile and app version. Demo/disconnected/missing inputs cannot be marked verified. No observation changes points or flight status; all profiles remain explicitly pending full-flight testing. Profile-disabled features are now excluded from scoring normalization and action monitoring.

Validation: 28 Node tests, five Rust tests, TypeScript/Vite build, design detector and a browser fixture at EFB/560 px widths in both themes. Main MSFS profile matching and missing-input checks cover Fenix, PMDG 737/777, iFly MAX, iniBuilds A350, Synaptic A220 and FBW. These are configuration/fixture checks, not real simulator certification. GitHub v0.2.5 is unchanged; this follow-up has not been committed or published.
