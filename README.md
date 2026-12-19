![ACARS Desktop](docs/previews/banner.png)

# OpenSim ACARS

[Download stable for Windows](https://github.com/aorly/OpenSim-Acars/releases/latest) · [Browse prereleases](https://github.com/aorly/OpenSim-Acars/releases)

From 0.3.3, select **Settings → App & support → App updates → Beta** for automatic preview updates. Stable is the default. Switching back waits for a newer stable build without downgrading.

[Join OpenSim on Discord](https://discord.gg/gE32mte4E) for flight tracking help, tablet setup and beta testing.

<p align="center">
  <strong>Minimalistic, site-first, open-source flight tracking &amp; Tablet EFB client for Virtual Airlines</strong><br/>
  Built for <strong>JetsGo Portugal</strong> and compatible with <strong>phpVMS v7</strong> — powered by <strong>Tauri v2 (Rust + React 19 + TypeScript)</strong>.
</p>

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-4121b5?style=flat-square" />
  <img alt="Platform: Windows" src="https://img.shields.io/badge/platform-Windows%2010%2F11-230c93?style=flat-square" />
  <img alt="Stack: Tauri v2" src="https://img.shields.io/badge/Tauri-v2%20(Rust%20%2B%20React%2019)-7056e8?style=flat-square" />
  <img alt="Simulators" src="https://img.shields.io/badge/Simulators-MSFS%202020%2F2024%20%7C%20X--Plane%2011%2F12-84c959?style=flat-square" />
  <img alt="phpVMS v7" src="https://img.shields.io/badge/phpVMS-v7%20Compatible-ffbf46?style=flat-square" />
</p>

---

Captured in the desktop app’s demo mode.

![Preflight dashboard](docs/previews/dispatch.png)

<details>
<summary>View descent tracking and the landing report</summary>

![Descent into Porto](docs/previews/tracking.png)

![Landing review after the demo flight](docs/previews/landing.png)

</details>

## Security and tablet access

The current source serves tablet data over HTTPS to paired devices. In Settings, issue a viewer or clearance-editor invitation, scan its QR code and verify the certificate fingerprint on the tablet against the desktop display before trusting the connection. Each invitation expires after five minutes and pairs one device. Use **Refresh paired devices** to revoke individual sessions. Stopping the server revokes all devices and rotates the certificate on the next start. Older v0.3.0 installers used a different LAN security model. See [security status](SECURITY.md).

## Philosophy

OpenSim ACARS follows a **site-first, neutral-telemetry** architecture:

- **100% HTTPS REST API (`X-API-Key`)** — Zero database credentials or direct SQL queries in the desktop client.
- **Neutral Telemetry, Server-Owned Rules** — The desktop client reads and exposes canonical simulator telemetry, SimVars, and L-Vars without hardcoding airline policy. Your Virtual Airline website manages dispatch, rule scoring, debrief charts, and pilot stats.
- **Pure Sum/Subtraction Scoring** — Flight scores start at `0` and strictly sum positive bonuses (`+pts`) and negative penalties (`-pts`) defined in the VA's Rules Manager.
- **White-Label Ready** — Any Virtual Airline running phpVMS v7 can rebrand OpenSim ACARS in minutes via `brand.config.json`.

---

## Flight workspace additions (0.2.11)

Recorded-flight replay synchronizes the map, altitude/speed profile and configuration/rule events from existing checkpoints. SimBrief revision review compares changes before replacing a selected plan; active recordings retain their existing OFP. See [Flight workspace](docs/FLIGHT_WORKSPACE.md) for availability and data limits. The ground-layout extension requires a compatible airline endpoint; servers without it retain their normal map and show a specific unavailable state.

## Key Features

### 1. Tablet EFB
The desktop app opens at 1280 × 840 and resizes down to 960 × 600. The LAN browser uses the same five-stage tablet layout.

### 2. Tablet Flight Workspace (In-App & Built-In LAN Server)
Start the built-in Rust HTTP server from **Settings → Connected services → Tablet EFB Browser (LAN)** and scan the QR code or open the displayed address in Safari or Chrome on any tablet on the same Wi-Fi — no cloud relay or external app required.

The LAN page shares the desktop React screens. Paired viewers can read the flight plan, telemetry and messages. A clearance-editor invitation also permits editing the flight’s shared notes. Desktop and tablet save edits locally and sync them when connected. Separate fields merge independently. The most recent edit to the same field wins. Manual checklist progress and display preferences are local to each device. Start, cancel, file, replay, company traffic, authenticated AIRAC search and sending messages stay on desktop. Weather and basemap services may require internet access. Rebuild the desktop app after changing the tablet UI. Cargo bundles the tablet with Node and Vite after npm ci.

Desktop and tablet features (availability varies by device):

- **Summary (SimBrief Loadsheet):** Flight #, Aircraft/Registration, Stand, From → To (RWY / SID / STAR / Alternate), STD/STA & ETE, Cruise FL & ISA deviation, **SimBrief Loadsheet & Weights** (`PAX`, `Cargo`, `Payload`, `Est ZFW`, `Est TOW`, `Est LDW`), and **SimBrief Fuel Order** (`Block`, `Trip`, `Taxi`, `Reserve`, `Alternate`, `Takeoff`, `Landing`, `Extra`).
- **Briefing (Weather, Full OFP & Hoppie):**
  - Left airfield sidebar (`DEP` / `ARR` / `ALTN`) with color-coded `VFR` / `MVFR` / `IFR` / `LIFR` flight-category dots.
  - Live **METAR & TAF** (routed via Rust native HTTP to avoid CORS, with SimBrief OFP weather fallback) and a **`Raw` | `Decode`** segmented toggle (wind, visibility, clouds, temp/dewpoint, QNH, category).
  - **Full SimBrief OFP Document** viewer with live line filtering and one-click copy.
- **Interactive Map + Vertical Flight & Terrain Profile:**
  - Light and dark route maps with a locally bundled MapLibre worker.
  - Guaranteed 60 FPS projected SVG **AIRAC / SimBrief route line**, waypoint dots, SID/STAR highlighting, and live green flown track.
  - **WX Radar** overlay — live global NEXRAD aviation precipitation radar (RainViewer color scheme 6).
  - **Significant weather:** optional SIGMETs, US/Alaska AIRMETs and high-level SIGWX forecasts, with validity/source details and selectable forecast steps. See [coverage and limitations](docs/WEATHER.md).
  - **Company Traffic** overlay — live VA pilots currently flying (`/api/acars`), with directional aircraft markers and hover tooltips (callsign, aircraft, pilot, FL/alt, GS, route).
  - **Vertical Flight & Terrain Profile** — real **Copernicus 90m DEM terrain silhouette** (Open-Meteo Elevation API), SimBrief **MORA** clearance line, planned Climb/TOC/Cruise/TOD/Descent profile, waypoint ticks, and live aircraft position dot.
- **Auto L-Var & SimVar Checklists:** 8 flight-phase checklists (*Preflight, Before Start, Before Taxi, Before Takeoff, Climb/Cruise, Approach, After Landing, Shutdown*) that auto-select your active phase, auto-verify items with a green `AUTO` pill from live aircraft telemetry, and support manual tap-to-toggle overrides.
- **Flight Log:** Pushback QNH vs METAR verification, Rotation/Takeoff Wind, Touchdown/Bounce summary, `+`/`-` rule events, and chronological switch/flap/gear/GSX/phase log.

### 3. Hoppie ACARS, AOC, CPDLC & D-ATIS
Configure your Hoppie logon code in **Preferences** to turn OpenSim ACARS into a full airline AOC link (delivering straight to cockpit MCDUs and thermal printers like the Fenix A320):
- **Auto Final Loadsheet Telex (`JGOOPS`)** sent on flight start.
- **Auto Arrival Gate Assignment (`JGOOPS`)** sent on descent with destination stand, expected runway, and live QNH.
- **Auto Post-Flight Debrief Receipt (`JGOOPS`)** sent on `On Blocks` (`OUT/OFF/ON/IN`, touchdown VS/G, final score).
- **Interactive EFB Controls:** Auto-polls inbox every 45s, one-tap **D-ATIS** requests (`DEP`/`ARR`), one-tap **CPDLC replies** (`WILCO` / `ROGER` / `STANDBY` / `UNABLE`), and direct **Company / Pilot-to-Pilot Telex**.

### 4. Multi-Simulator & 35+ Airliner Profiles
- **MSFS 2020 & MSFS 2024:** Dynamic `SimConnect.dll` loader (`libloading`) reading **55 SimVars** (position, speeds, G-force, fuel, engines, lights, flaps, gear, spoilers, autobrake, reversers, COM1/2, NAV1/2, squawk, transponder mode, wind, QNH, sim rate, pause, slew, warnings) + **107 configured aircraft/GSX L-Var names** (Fenix A319/A320/A321, iniBuilds A300/A350, PMDG 737/777, FlyByWire A32NX, iFly 737 MAX, Synaptic A220, Aerosoft, GSX).
- **X-Plane 11 & X-Plane 12:** Native UDP telemetry receiver (`127.0.0.1:49003`).
- **35+ Bundled Aircraft Profiles:** Auto-matched by aircraft `TITLE` with a recursive boolean rule evaluator (`all` / `any` / `not`, 8 comparison/bitmask operators, `"ignore"` support, and documented SimVar mappings. Missing profile-dependent switch readings remain unavailable and cannot trigger an OFF-state penalty).

### Aircraft compatibility
Preferences → Aircraft connection shows the detected profile, actual companion/fallback source, received profile/GSX variables and unavailable inputs. Optional cockpit observations are stored locally for that aircraft and app version. They do not certify a complete flight or change scoring. See [the aircraft validation ledger](docs/AIRCRAFT_VALIDATION.md).

### 5. Precision Flight Engine & Quality of Life
- **Full OOOI State Machine:** `Boarding` → `Pushback` → `Taxi` → `Takeoff` → `Climb` → `Cruise` → `Descent` → `Approach` → `Go Around` → `Landing` → `Taxi` → `On Blocks`.
- **High-Detail Flight Metrics:** Pushback QNH vs METAR, aircraft-only VR vs rotation IAS, liftoff IAS/pitch & takeoff wind, 2-second peak landing G-force window, runway threshold distance & centerline offset, multi-touch/bounce & go-around tracking, turbulence + seatbelt monitoring, and versioned departure/approach/rollout traces sampled by the current 250 ms companion poll (normally about 4 Hz; actual median cadence is reported), plus whole-flight systems samples every five seconds.
- **Safety & Reliability:** Serialized durable current/previous checkpoints (with legacy JSONL recovery), retained submission payloads until the site acknowledges trace storage, process-lifetime SimConnect DLL loading, close-during-flight confirmation guard, Windows System Tray hide/restore, Always-on-Top Pin, Cabin PA chimes, Discord Rich Presence, MSFS `UserCfg.opt` scenery scanner, built-in Demo Flight mode, and signed in-app updates with flight-safe installation.

---

## Quick Start (Pilots)

1. Download the latest Windows installer (`.exe` or `.msi`) from the [Releases](https://github.com/aorly/OpenSim-Acars/releases) page.
2. Launch **OpenSim ACARS** and paste your **Pilot API Key** from your Virtual Airline profile.
3. *(Recommended for aircraft/GSX switch telemetry)* Install the [read-only telemetry companion](msfs-bridge/README.md) in your active MSFS `Community` folder and restart MSFS. It checks all configured names for existence; only variables actually supplied by your aircraft/add-ons are recorded. The MobiFlight WASM Module remains a fallback, but its version 1.0.1 listing is limited to the first 1,000 simulator variables.
4. *(Optional, Tablet EFB)* Open **Preferences (gear icon)** → **Start Tablet Browser Server**, allow Private/Home Wi-Fi access if Windows Firewall prompts, and scan the QR code with your tablet’s camera. The code is generated locally and includes the assigned port.
5. *(Optional, Hoppie AOC)* Add your Hoppie logon code in **Preferences** for automatic cockpit loadsheets, arrival gate assignments, D-ATIS, and CPDLC replies.

## Connection and saved settings

From v0.2.8, open **Settings → Aircraft & simulator → Airline connection** to change the airline URL or pilot API key. **Save & reconnect** verifies the connection first. Keep **Remember API key on this PC** enabled to reconnect automatically next time, or disable it to keep the key only for the session. Connection changes are blocked while a flight needs finishing or recovery.

General preferences save on the device and survive normal restarts and updates. The Windows desktop migrates remembered airline and Hoppie credentials to Windows Credential Manager. Forgetting the airline key clears its saved Windows credential. Preferences that older releases never saved cannot be restored retroactively.

## Automatic updates

Starting with v0.2.7, the Windows app checks for updates at startup and every six hours. Signed packages download in the background and install on the next safe app restart, or through **Restart & install**. Active, starting, interrupted and unsubmitted recordings prevent installation. Preferences also provides a manual check and retry.

**Install v0.2.7 manually once if you currently use v0.2.5 or older.** Those versions cannot install this updater automatically. The configured GitHub release repository must be public for pilots to download without a GitHub account. Maintainers: see [release signing and recovery](docs/UPDATES.md).

---

## Backend Compatibility (phpVMS v7)

OpenSim ACARS works out of the box in two modes:

1. **Full VA Module (`/api/v1/acars/*`):** Connects to a dedicated phpVMS v7 module (such as `OpenSimAcarsServer`) providing `/bootstrap`, `/rules` (ETag), `/dispatch/active` (SimBrief Loadsheet, waypoints with altitude/MORA, full OFP text, runways), `/stand`, `/pilot/scenery`, and `/flights/{start,position,finish,cancel}` with gzipped HD phase traces and native phpVMS `acars` log writing (`AcarsType::LOG`).
2. **Stock phpVMS v7 Fallback (`/api/*`):** Automatically falls back to standard phpVMS v7 REST endpoints if the extended module is not present.

---

## White-Labeling for Your Virtual Airline

Edit `brand.config.json` in the repository root before building:

```json
{
  "brandName": "OpenSim ACARS",
  "airlineName": "Your Virtual Airline",
  "defaultApiBaseUrl": "https://your-va.example.com/api/v1/acars",
  "defaultSiteUrl": "https://your-va.example.com",
  "discordAppId": "YOUR_DISCORD_APP_ID",
  "githubRepo": "your-org/your-acars-repo",
  "appVersion": "0.2.4"
}
```

---

## Local Development & Building from Source

### Prerequisites (Windows 10/11)
- **Node.js 20+** (`npm`)
- **Rust toolchain** (`rustup` / `cargo` stable) + MSVC Build Tools
- **Windows WebView2 Runtime** (pre-installed on Windows 11)
- **MSFS SimConnect.dll** (auto-detected at runtime from `C:\MSFS 2024 SDK\SimConnect SDK\lib\SimConnect.dll`, `C:\MSFS SDK\...`, `%MSFS_SDK%`, or alongside the `.exe`)

### Commands
```powershell
# Install dependencies
npm install

# Run web UI preview (includes Demo Flight mode)
npm run dev

# Type-check & build production frontend bundle
npm run build

# Validate recording, profile and compiled simulator-module compatibility
node --test tests/*.test.mjs
cargo test --manifest-path src-tauri/Cargo.toml --lib

# After changing SUBSCRIBED_LVARS, rebuild the companion with the installed MSFS SDK
./msfs-bridge/build.ps1 -Sdk "C:/MSFS 2024 SDK"

# Build signed native Windows app & NSIS/MSI installers
npm run build:signed

# Equivalent: the build command also loads the protected local signing backup
npm run tauri build
```

The maintainer helper loads the protected local signing backup on its original Windows account, or uses TAURI_SIGNING_PRIVATE_KEY and TAURI_SIGNING_PRIVATE_KEY_PASSWORD supplied by CI. Do not copy the private key into the repository or generate a replacement for an existing airline release. See [release signing](docs/UPDATES.md).

Built installers are output to:
- `src-tauri/target/release/bundle/nsis/OpenSim ACARS_<version>_x64-setup.exe`
- `src-tauri/target/release/bundle/msi/OpenSim ACARS_<version>_x64_en-US.msi`

The build uses the checked-in compiled companion package. The Microsoft Flight Simulator SDK is needed to rebuild that companion when its requested variables change. Release checks reject a mismatch between the native subscription list and the compiled WASM schema. See [telemetry coverage and outstanding work](TELEMETRY.md).

### Automated GitHub Releases
Pushing a semantic version tag (`v*`, e.g. `git tag v0.2.5 && git push origin v0.2.5`) triggers [.github/workflows/release.yml](.github/workflows/release.yml), which compiles the Rust + React app on `windows-latest` and automatically publishes the `.exe` and `.msi` installers to GitHub Releases.

---

## Project Structure

```text
├── brand.config.json               # White-label airline branding & default endpoints
├── .github/workflows/release.yml   # Automated Windows NSIS/MSI release builder
├── src/
│   ├── App.tsx                     # Main app shell, polling loop, Hoppie AOC, Settings
│   ├── components/
│   │   ├── FlightMap.tsx           # MapLibre GL + SVG route overlay + WX Radar + Company Traffic
│   │   ├── VerticalProfile.tsx     # Vertical flight and terrain profile
│   │   ├── TabletEfbView.tsx       # 5-stage in-app tablet flight workspace
│   │   └── mapStyle.ts             # CARTO Dark/Voyager & PMTiles basemap styles
│   ├── engine/
│   │   ├── flightEngine.ts         # OOOI state machine, rule evaluator, HD traces, landing math
│   │   ├── aircraftProfiles.ts     # Recursive phpvms/acars-config profile & switch monitor
│   │   ├── preflightChecks.ts      # Live pre-flight readiness checks
│   │   ├── journal.ts              # Crash-recovery session persistence
│   │   └── cabinAudio.ts           # Web Audio PA phase chimes
│   ├── services/
│   │   ├── acarsApi.ts             # JGO API v1 + phpVMS v7 fallback + Demo adapter
│   │   ├── hoppieService.ts        # Hoppie ACARS, Loadsheet/Gate/Debrief AOC, CPDLC & D-ATIS
│   │   ├── metarService.ts         # Live METAR/TAF fetcher & METAR decoder
│   │   ├── networkService.ts       # Company traffic (/api/acars), RainViewer radar, VATSIM check
│   │   └── updater.ts              # GitHub Releases update checker
│   └── data/aircraft-profiles/     # 35+ bundled airliner profiles (BSD 3-Clause)
└── src-tauri/
    └── src/
        ├── lib.rs                  # Tauri v2 commands, native HTTP bridge, tray & close guard
        ├── sim/simconnect.rs       # Dynamic SimConnect.dll + MobiFlight WASM L-Var bridge
        ├── sim/xplane.rs           # Native X-Plane 11/12 UDP telemetry receiver
        ├── tablet/                 # Embedded pure-Rust LAN HTTPS server & browser EFB app
        ├── discord/mod.rs          # Local Discord Rich Presence IPC
        └── scenery/mod.rs          # MSFS UserCfg.opt & installed airport scanner
```

---

## Credits & License

- **License:** [MIT License](LICENSE)
- **Bundled Aircraft Profiles:** Adapted from [phpvms/acars-config](https://github.com/phpvms/acars-config) under the BSD 3-Clause License.
- **Map, Weather & Terrain Data:** [MapLibre GL](https://maplibre.org/), [CARTO](https://carto.com/) / [OpenStreetMap](https://www.openstreetmap.org/), [RainViewer](https://www.rainviewer.com/), [Open-Meteo Elevation (Copernicus DEM)](https://open-meteo.com/), [VATSIM METAR](https://metar.vatsim.net/), [AviationWeather.gov](https://aviationweather.gov/), and [Hoppie ACARS](https://www.hoppie.nl/acars/).

### Network D-ATIS

In Briefing → Comms, leave D-ATIS source on Auto and choose the departure or arrival airport. ACARS reads the signed-in airline profile and checks its VATSIM CID and IVAO VID against current pilot connections. When several sources are active, select the one you are flying with. The briefing shows the returned station text, source and UTC retrieval time on desktop and the paired tablet.

IVAO and VATSIM requests use your configured Hoppie logon.
