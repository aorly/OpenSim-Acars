# Compact desktop interface — 2 December 2026

The user selected a fixed 560 × 840 logical-pixel companion and retained mini mode. Final feedback removed Score/Fuel/HD Traces from the main strip and required a no-scroll Flight view with Start flight before all other flight information.

## Final layout

- Persistent app header with identity, pin/map/mini/preferences controls; simulator/demo status in the bottom bar.
- Start flight appears first, above the flight overview and map, with the original busy/preflight gating.
- Flight contains only phase, altitude and groundspeed. Missing simulator data shows a dash. The redundant planned-route/cruise/alternate block was removed after user feedback.
- Normal Flight and active Flight do not scroll. Collapsed readiness prioritizes up to two required/advisory reasons; View checks shows every check in a dedicated full-height view, replacing the route/map temporarily. All original checks still gate starting.
- Flight / Weather / Events / Comms navigation uses Lucide icons, labelled panels and keyboard arrows/Home/End. Long weather/event content can scroll independently.
- Preferences has its own view with a back control. Mini mode is 560 × 128 and retains Expand even if a booking disappears.
- Native title bar remains. Tauri disables resizing/maximizing; the native compact command restores the same 560 × 840 dimensions.
- Map observes its container size so changing tabs, checks or window mode resizes the canvas. Vite excludes Rust build outputs to prevent EBUSY watcher crashes.

## Verification

TypeScript and Vite production builds pass; scoped whitespace checks and the design detector pass. At 560 × 840, measured normal Flight panel clientHeight equals scrollHeight (110px), full demo checks also fit without scrolling (608px), and active Flight fits without scrolling (266px). The first main action is Start flight. Demo connect → start → phase advance → mini/expand → keyboard navigation → preferences/themes → finish was exercised using DemoApiAdapter; no real flight was filed and no Hoppie message was sent. Simulator/service/flight lifecycle function bodies were compared to the captured pre-edit source and are unchanged.

The native executable build was attempted but Windows held the running target/release/jgo-acars.exe open. The user explicitly chose to build it themselves afterward. Source/config contracts were checked, but do not claim a rebuilt Windows executable was verified. Close the running app before building:

```powershell
npm run tauri build
```

This task did not bump the version, publish a release or install an executable. Existing uncommitted simulator/aircraft-profile/engine/types/Cargo.lock work was preserved.

## Files and recovery

Presentation changes: src/App.tsx, src/components/WorkspaceTabs.tsx, src/styles/tokens.css and map resize handling in src/components/FlightMap.tsx. Window changes: src-tauri/tauri.conf.json and the two size constants in src-tauri/src/lib.rs. Development fix: vite.config.ts. PRODUCT.md/DESIGN.md record the confirmed product and UI direction.

Pre-edit copies, including the previously dirty App.tsx, are at H:/jetsgo portugal/tmp/acars-ui-redesign-20261202/baseline/. Restore from those copies rather than git reset, which would discard pre-existing work. Review files individually if other work has changed them since. Current frontend assets are rebuilt in dist/.


## Minimal basemap follow-up

Replaced the CARTO-key-dependent raster/OSM fallback with OpenFreeMap vector data using its published Positron style metadata. mapStyle.ts applies a local quiet palette before the style is committed: dark navy/slate or pale land/blue-grey water, country boundaries and airport geometry only. Street/place/POI labels, buildings, roads, relief, sprites and glyph requests are removed from the default style. Sources/attribution and geometry filters are preserved. Optional existing PMTiles still use their own earth/water geometry with matching colors.

Planned route is solid purple, flown track green; overlay colors adapt to the selected map theme. App theme sets the default, with a manual map toggle retained. Airport pins/controls follow the map's own theme even when manually different from the app. Compact provider attribution is enabled. Removed duplicate route/AIRAC legend; the route is already above the map and AIRAC stays in the app status bar.

The provider requires no map API key: https://openfreemap.org/ . Its style source and integration were checked against https://openfreemap.org/quick_start/ and the live published style metadata. Three isolated map-style tests pass (default provider, theme transformations/filter/attribution preservation, PMTiles palettes). Dark and light vector maps rendered in the browser, app-theme alignment was checked, and Flight remained non-scrolling. Historical worker/HMR errors in the browser log predate the clean reload; no new rendering error was observed for the verified vector map. Windows binary remains for the user to build as agreed.
