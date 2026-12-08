# OpenSim ACARS desktop interface

## Direction
Use one tablet workspace at 1280 × 840, resizable down to 960 × 600. Keep the primary flight action visible and place long content inside its tab.

## System
Use native Windows UI typography (Segoe UI), tabular operational measurements, clear type hierarchy and labels no smaller than 11px. Dark graphite/navy surfaces for simulator-side use; light theme uses cool neutral surfaces. Keep ultramarine as the interactive accent, gold for attention/map selection, and green/red for actual status. Flat sections and precise dividers replace the single tall gradient card. No decorative images, glass layers, fake gauges or ornamental aircraft graphics. Real map, route and data provide aviation identity.

## Interaction
Immediate pressed feedback, subtle 140ms panel entry that respects reduced motion, stable navigation with roving keyboard focus and correctly labelled panels. All settings and long event lists scroll inside their own region. Pin and map controls expose pressed state. Status is expressed with text as well as color. Existing mutations and flight engine behavior are preserved.

## Validation
Check sign-in/demo, preflight expansion, active demo, all five tabs, settings, both themes, map visibility and resizing at the tablet dimensions. Build TypeScript/Vite and check Rust window changes if the toolchain is available. Do not start/file a real flight or send Hoppie/Discord messages for UI testing.


## Basemap

Default OpenFreeMap vector map uses locally themed navy/slate or pale grey/blue land and water. Keep country outlines and close-up airport geometry; omit general street/place/POI labels, roads, buildings and relief. Planned route is solid purple; flown track green; aircraft gold with a contrasting stroke. Pins and controls use the map's selected theme, which follows the app unless manually overridden. Provider attribution remains; avoid duplicating route/AIRAC information inside the map.


## EFB overview refinement — 2 December 2026
Main EFB uses a dominant route area with aircraft and planned schedule beside it, a concise live readings row and loadsheet/fuel disclosures. Flight actions lead; window controls stay in the shared app header. Normal-case dock labels and restrained selection replace duplicated shortcuts and ornamental pills. No persistent live-score badge. Direct distance is labelled explicitly; route completion requires a later route-aware calculation. Current operating principles and validation checks are maintained in this document; local design worklogs are excluded from distribution.

## User refinement — site palette, no borders
The user rejected the conservative bordered treatment. Use the site palette exactly for brand: ultramarine #230c93, sunflower #ffbf46, watermelon #e83151 and moss #84c959. EFB route and selected navigation carry ultramarine; supporting surfaces are borderless white/lavender in light mode and purple-black/plum in dark mode. Separate content through surface tone, spacing and typography, with no outlined cards or decorative dividers. Retain visible keyboard focus outlines. Gold, red and green communicate meaningful states rather than coloring every tile. This supersedes earlier card-border recommendations.

## Contextual EFB behavior
Overview airport briefing follows flight phase without forcing navigation. Weather uses explicit source and UTC observation age; imports are not presented as live measurements. Separate planned schedule from recorded OOOI times. Tracking state must distinguish not started, paused/disconnected and demo; server receipt is claimed only after the actual operation response. EFB file/cancel actions require inline confirmation, with a specific missing-IN warning. Window-mode changes preserve the session. Long EFB details may scroll internally.

## Map and Briefing composition
Briefing has airport context on the left and a readable workspace on the right, with three stable sections: Weather, Flight plan, Comms. Weather uses decoded facts with restrained Lucide icons and retains raw originals; forecast, loading, missing and stale states must not imply clear conditions or live data without evidence. Document actions are labelled; clipboard success appears only after success. All surfaces remain borderless.

Map uses a horizontal toolbar and an optional side inspector, resizing the map instead of permanently obscuring it. Use one inspector at a time; preserve search and profile preference. Vertical profile is collapsible and must disclose missing altitude/terrain data rather than synthesizing an unlabeled measured-looking chart. Geographic base defaults to key-free OpenFreeMap with quiet locally themed colors and preserved attribution.

## Aircraft compatibility in Preferences
Use a flat borderless section with three factual groups: profile, actual switch transport and available readings. Stack those groups at narrower widths. Live/unknown/demo/disconnected and profile-disabled states use explicit text. Keep the per-reading comparison table behind one native disclosure, with actual measured values and sources. Save manual observations locally for aircraft/profile/simulator/app version; never label a local observation as a full flight certification. Preserve keyboard focus, both themes and the tablet layout.

## Unified workspace and Settings — 6 December 2026
Settings uses six task-based sections: Aircraft & simulator, Flight preferences, Display & sound, Connected services, Installed airports and App & support. Wide EFB layouts use a quiet left navigation rail and one borderless working surface. Keep all existing settings/actions and their persistence. Selected navigation is ultramarine, controls use restrained surface tones and visible keyboard focus. Checklist, log, sign-in, empty flight and submitted receipt use the same typography, surfaces and spacing. No new simulator-control behavior or native window changes.

## Denser EFB frame — 7 December 2026

Main EFB default is 1280 × 840 logical pixels. Use one 48px app header containing brand/pilot/AIRAC, current flight and honest tracking/simulator state. Remove the duplicate EFB status strip and main-EFB footer; those facts belong in the shared header. Keep the login footer where the shared EFB context is absent. Use the left navigation rail on tablet screens. The Map toolbar is 48px with the existing explicit inspector controls. These changes prioritize the working canvas and preserve all flight actions and settings. Do not remove navigation labels or hide simulator-disconnected/paused/demo states to gain room.


### Ground context and source health — 7 December 2026

Keep the 48px EFB frame. Use a single phase-aware shortcut in the existing dock rather than a new status band. All navigation remains manual. Ground views reuse the map and theme, with a quiet caption identifying geometry sources and missing stand/taxi guidance. Connections is an on-demand panel using the existing surface/ink tokens; each source has its own freshness and retry, without an ambiguous global green badge.


## Recovery and evidence — 7 December 2026

Use one on-demand recovery workspace from the shared toolbar; do not add another permanent status strip. Distinguish tracking checkpoints, interrupted flights, frozen uploads and confirmed receipts. Show checkpoint UTC, attempts, cause and one relevant next action. Receipt confirmation is separate from report approval. Keep demo receipts explicitly synthetic, scoped separately from real pilots. Do not silently discard a journal or reset an active flight.

Debrief events seek replay and explain original rule conditions, actual available values, source, observed timing and score impact. New events freeze the rule-set identity and predicates; historical events display missing thresholds honestly. Use a short recorded metric plot around supported numeric events, including the original threshold and event time. Missing columns and recording gaps remain visible limitations. This does not change scoring policy or infer continuous measurement between samples.

## December 2026 desktop workspace

The wide EFB uses a left rail with the phase shortcut and connections at the bottom. Keep the flight action first. The route graphic expresses direct distance progress only. Use the map for the actual track. Keep manual checklist overrides consistent with the overview count. Verify both themes at 1280 × 840 and 960 × 600. Shared surface rules live in src/styles/workspace.css.

## Concept D · December 2026

Use the editable [flight frame](https://www.figma.com/design/J724i7lSqLlAcagvWxulje?node-id=23-2) as the reference. Keep one primary action, an ultramarine airframe panel with gold linework and a separate sector panel. Sunflower gold highlights the next action and active navigation on the dark canvas. Reserve the existing warning and danger colours for operational issues. In light mode use ultramarine for buttons and ultramarine for emphasis on a pale gold selection.

The aircraft outline is decorative. Registration, airport names, times and readings come from the dispatch or simulator. Leave missing data blank with a dash. Compare airports before opening a single report. Keep checklists focused on the remaining tasks and allow review of completed items. Verify the 1024 × 704 tablet view in addition to the desktop sizes above.
