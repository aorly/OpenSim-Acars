# OpenSim ACARS desktop interface

## Direction
Mode: Operate. Compact desktop flight companion, 560 × 840 logical content pixels. Native title bar remains; resizing and maximizing are disabled. Mini mode is a separate fixed 560 × 128 content window. It must restore the normal dimensions reliably.

## First viewport
Persistent 64px app header, a concise route overview, optional map (195px in secondary tabs, filling available space on Flight), a compact three-value strip (phase, altitude, groundspeed), and an independently contained workspace. Four icon-and-text workspace tabs sit at the bottom, above a slim simulator/demo/AIRAC status bar. Start flight is the first action above all route/map information. Flight is a no-scroll view; full checks replace the map/overview rather than extending the page. Other tabs may scroll their own long content. Preferences replace the workspace rather than stacking above it. Login has one primary action and places the endpoint in a disclosure.

## System
Use native Windows UI typography (Segoe UI), tabular operational measurements, clear type hierarchy and labels no smaller than 11px. Dark graphite/navy surfaces for simulator-side use; light theme uses cool neutral surfaces. Keep ultramarine as the interactive accent, gold for attention/map selection, and green/red for actual status. Flat sections and precise dividers replace the single tall gradient card. No decorative images, glass layers, fake gauges or ornamental aircraft graphics. Real map, route and data provide aviation identity.

## Interaction
Immediate pressed feedback, subtle 140ms panel entry that respects reduced motion, stable navigation with roving keyboard focus and correctly labelled panels. All settings and long event lists scroll inside their own region. Pin, map and compact controls expose pressed state. Status is expressed with text as well as color. Existing mutations and flight engine behavior are preserved.

## Validation
Check sign-in/demo, preflight expansion, active demo, all four tabs, settings, both themes, map visibility and compact/expanded modes at the fixed dimensions. Build TypeScript/Vite and check Rust window changes if the toolchain is available. Do not start/file a real flight or send Hoppie/Discord messages for UI testing.


## Basemap

Default OpenFreeMap vector map uses locally themed navy/slate or pale grey/blue land and water. Keep country outlines and close-up airport geometry; omit general street/place/POI labels, roads, buildings and relief. Planned route is solid purple; flown track green; aircraft gold with a contrasting stroke. Pins and controls use the map's selected theme, which follows the app unless manually overridden. Provider attribution remains; avoid duplicating route/AIRAC information inside the map.
