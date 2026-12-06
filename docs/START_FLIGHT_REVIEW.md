# Start Flight and aircraft power review

6 December 2026. Source reviewed: released v0.2.7. A tester reported a Fenix A320 power loss when clicking Start Flight. The exact client/add-on/simulator versions, timestamp, electrical configuration and incident recording have not been supplied. No hardware reproduction was performed; cause remains unconfirmed.

## What the current code does

- App.tsx handleStartFlight reserves the native update guard, starts the website report, creates the in-memory flight engine/action monitor, requests departure weather and nearest stand, and resets local recording/UI state.
- If a Hoppie logon is configured, it sends a formatted loadsheet telex. This is a network message; the client contains no direct battery, generator, external-power, fuel/payload or engine-control call in this path. Connected third-party behavior is outside this source review.
- Simulator polling is already running before Start Flight. It changes from once per second while idle to four times per second while recording, using the same native provider. This timing difference is not proof of an electrical effect.
- Native SimConnect exports are data definitions, telemetry requests, dispatch and client-data communication. The read-only WASM companion checks existing variables and reads their values. Its SetClientData call publishes to its own telemetry area; it does not set aircraft variables.
- The MobiFlight fallback sends discovery/heartbeat/subscription commands on its client-data channels. Configured subscriptions read existing L-Vars; they contain no aircraft-control expressions. Tests of the packaged companion check its actual imports and telemetry output channel. These checks do not certify every external add-on interaction.

## Evidence required next

Record the exact ACARS version, simulator version, Fenix version, UTC timestamp and report ID. Establish whether only the displays/electrical supply failed or whether engines stopped, and whether the aircraft was on external power, APU or generators. Retain the ACARS diagnostic/flight recording plus simulator/add-on logs around the click. Note Hoppie, ground-services and hardware/controller integrations.

If reproducible, compare in a stationary test setup, changing one integration at a time: confirm supply before/after Start Flight, then compare with optional Hoppie messaging disabled and, separately, the telemetry companion/fallback isolated. Keep the report and use normal cancellation/recovery afterward; do not delete recordings or experiment during an active flight.

No simulator behavior or published installer was changed for this investigation. The source review found no direct power-off command; it does not establish that ACARS or an integration could not contribute indirectly.
