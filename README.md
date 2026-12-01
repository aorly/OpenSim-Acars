# OpenSim ACARS

Minimalistic, site-first, open-source flight tracking client for Virtual Airlines (built for **JetsGo Portugal** and compatible with **phpVMS v7**), powered by **Tauri v2 (Rust + React + TypeScript)**.

## Features
- **100% API-Driven (`X-API-Key`):** Works with a dedicated `/api/v1/acars` VA module or automatically falls back to standard phpVMS v7 `/api/*` endpoints.
- **Native Multi-Sim Telemetry:** Windows MSFS 2020/2024 via dynamic `SimConnect.dll` (including MobiFlight WASM L-Var support for GSX & Fenix/FBW) + X-Plane 11/12 native UDP.
- **Instant Moving Map:** MapLibre GL + CARTO/PMTiles + SimBrief/AIRAC waypoints, SID/STAR/RWY overlays, altitude-based auto-zoom, and Dark/Light map toggle.
- **Precision Flight Engine:** OOOI phase tracking, Pre-Flight Checks, Stand & Runway Threshold/Centerline detection, Peak Landing G-force, Go-Around & multi-touch detection, Turbulence + Seatbelt monitoring, adaptive Departure/Approach/Landing HD traces, and crash-safe local journaling.
- **Pilot Quality-of-Life:** Compact Mini Bar, Always-on-Top Pin, Windows System Tray, Live METARs, Hoppie CPDLC/Telex/D-ATIS, Cabin PA cues, Discord Rich Presence, and installed airport scenery scanner.
- **White-Label Ready:** Customize airline branding, default API endpoint, Discord App ID, and GitHub update repo in `brand.config.json`.

## Development

### Prerequisites (Windows)
- Node.js 20+ (`npm`)
- Rust toolchain (`rustup` / `cargo`) + Windows WebView2 Runtime

### Run Frontend Preview
```powershell
npm install
npm run dev
```

### Build Windows Desktop App & Installer
```powershell
npm install
npm run tauri build
```

## License
MIT License. Bundled aircraft profiles in `src/data/aircraft-profiles/` are adapted from [phpvms/acars-config](https://github.com/phpvms/acars-config) under BSD 3-Clause.
