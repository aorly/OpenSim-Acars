# Aircraft checklists

JSON is the source of truth. No website/backend change is required, and bundled checklists work offline. Definitions are simulation flow aids, not approved manufacturer checklists or emergency procedures. Confirm against the installed add-on documentation and your airline's procedures; the initial definitions still need aircraft-by-aircraft pilot review. No performance settings, flap angles, transition altitudes or engine limits are invented.

## Files

- `src/data/checklists/aircraft/<icao>.json`: one definition per aircraft type. Contains its ICAO, display name, shared template, literal title aliases and optional per-item overrides.
- `src/data/checklists/templates/*.json`: shared normal flows for Airbus, Boeing, classic jets, MD, turboprop, retractable-gear piston, fixed-gear piston and generic aircraft. Sharing avoids copying the same rows into every variant.
- `src/services/checklists.ts`: validation, type selection, safe telemetry evaluation and manual-state scope.
- `src/data/checklists/catalog.ts`: automatically bundles all definitions. Add JSON then run the checks; no UI registration list to edit.

Live aircraft-title matches take priority over the booked type. A unique match is required; ambiguous titles use Generic. Without a title match, the booked type is labelled as dispatch-based and requires verification. The Aircraft checklist selector always permits a manual choice. Unknown types have a generic flow, never a silently guessed Airbus checklist.

## Editing a type

Each definition uses `schemaVersion: 1`, a unique lowercase `id`, uppercase `icao`, `name`, `template`, literal `titleAliases`, and `overrides`. An override key is `groupId.itemId`; the replacement must retain the original item `id`. For example, `before_taxi.engines` may describe two, three or four engines, confirmed manually. Type-specific changes can be made without modifying shared flows. To make an entirely separate flow, add a template and reference it from that type.

Groups contain `id`, `label`, `phases` and ordered `items`. Items contain `id`, `label`, `expected` and optionally `condition: {metric, op: "eq", value: true/false}`. No embedded JavaScript, expressions, simulator writes or remote instructions are executed. The validator permits only supported boolean metrics. Leave procedural/unsupported checks manual. The gear-down metric reports handle position in MSFS; gear indications remain a separate manual confirmation. Exact landing flaps, autobrake modes, engine stabilization and takeoff performance must not be inferred from a generic positive flap index or a single engine-running bit.

A live reading checks a row only when it is available and matches. Missing/disabled telemetry remains unknown, including OFF checks; disconnected readings never auto-verify. Demo readings are visibly marked. Manual confirmations are isolated by flight/bid, registration, chosen checklist, simulator aircraft title and simulator. Reset Manual affects only that scope. Manual confirmations and the selected checklist/phase are saved locally, scoped by airline, pilot, demo/live session, flight/bid, tail, chosen checklist and simulator aircraft. They survive opening Settings and restarting the app. A changed checklist definition invalidates old confirmations. Automatic checks remain live and are never restored as measured readings. Storage failures are shown explicitly. These local confirmations are not completed flight records. Checklists have no speech or voice interaction.

## Validation and release policy

Run `node --test tests/*.test.mjs` then `npm run build`. Tests resolve every type and override, exercise aircraft selection, ensure piston/TBM flows do not acquire Airbus items, and cover missing telemetry and cross-flight isolation. Check both themes and compact/EFB widths in demo. Do not start a real flight for UI validation.

The owner subsequently authorized publication of v0.2.10 on 7 December 2026. The earlier v0.2.9 draft remains withdrawn. Future releases require an explicit owner instruction; see AGENTS.md.

Reference material reviewed for terminology/context, without reproducing proprietary checklists:
- https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-sop/
- https://docs.flybywiresim.com/aircraft/common/flypados3/checklists/
- https://downloads.pmdg.com/supportfiles/Docs/PMDG_737_MSFS_Tutorial.pdf
- https://www.faa.gov/air_traffic/publications/atpubs/CNT/5-1-L.htm
- https://www.faa.gov/air_traffic/publications/atpubs/CNT/5-2-p.htm
