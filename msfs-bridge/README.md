# Read-only simulator telemetry companion

This standalone MSFS Community package lets OpenSim ACARS read the configured aircraft and GSX L-Vars without MobiFlight 1.0.1's first-1,000-variable listing limit. It does not replace MobiFlight or FSUIPC.

## Install

Copy `package/opensim-acars-telemetry` into the simulator's active Community folder, then restart Microsoft Flight Simulator. Start the rebuilt ACARS app. The Windows installer also includes a copy under `msfs-bridge/opensim-acars-telemetry` in the application resources directory; installing ACARS does not automatically discover or modify every simulator Community folder.

The local test machine uses `H:/addons/Community`. Installing this package during a running simulator session takes effect on its next restart. No simulator restart is triggered by the build or installation script. To remove the companion, delete only the `opensim-acars-telemetry` folder; ACARS retains its existing MobiFlight fallback.

## Build and verify

From the ACARS project, run `./msfs-bridge/build.ps1 -Sdk "C:/MSFS 2024 SDK"`, then `node --test tests/bridge-wasm.test.mjs tests/simconnect-sdk.test.mjs` and `cargo test --manifest-path src-tauri/Cargo.toml --lib`. Build the companion before packaging ACARS whenever `SUBSCRIBED_LVARS` changes. The script generates `variables.h`, compiles the WASM with the Microsoft SDK, and creates the package manifest/layout.

## Data contract

The module checks each of the 107 requested names with `check_named_variable` before `get_named_variable_value`; absent names remain NaN. It never creates variables, sets simulator state or executes calculator commands. Its only write is to its own telemetry ClientData area, `OpenSimACARS.ReadOnly.LVars.V1`. The fixed packet contains version, count, heartbeat sequence, ordered-name FNV-1a hash and float64 samples. ACARS accepts only matching schema/length and changing heartbeats; it drops stale module data after three seconds. A real zero is retained, and unavailable variables are omitted. Profiles still determine which raw names apply to the selected aircraft.

The compiled-WASM test instantiates the actual binary with stubbed simulator imports and checks missing/zero behavior and an allowlist of read-only simulator calls. Rust tests check wire schema, invalid/truncated packets and stale/repeated heartbeats. These tests do not replace a real MSFS/Fenix flight check after restarting the simulator.
