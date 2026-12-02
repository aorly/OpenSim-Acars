# OpenSim ACARS

<!-- impeccable:product-schema 1 -->

## Platform
web

React interface hosted in a native Windows Tauri v2 application. Browser preview is for development; desktop commands require Tauri.

## Users and purpose
Virtual-airline pilots run ACARS beside MSFS or X-Plane to prepare, track and file their flight. The client follows the site's flight booking and preserves simulator telemetry and interrupted-flight recovery.

## Confirmed constraints
The user explicitly selected a compact fixed-size companion of approximately 560 × 840 logical pixels and retained mini-bar mode. The user authorized rethinking the whole interface. Preserve the existing flight engine, API adapters, rules, telemetry, journal, simulator integrations, maps, METAR, Hoppie communications, settings, scenery scanner, tray and always-on-top actions.

## Brand commitments
OpenSim ACARS is the configured product name; JetsGo Portugal is the configured airline. Read identity and endpoints from brand.config.json. The existing ultramarine/gold/watermelon/green brand values remain recognizable; operational colors must communicate real state.

## Operating principles
- Current flight and simulator state must be understandable at a glance.
- Navigation and primary actions remain in predictable places inside the fixed window.
- Settings have their own view; they do not push flight controls down a long document.
- Missing telemetry is not a measured zero or a readiness claim.
- Demo data is explicitly labelled and must not file a real flight.
