# OpenSim ACARS agent notes

## Release authorization (7 December 2026)

The owner explicitly requested uploading the new version after the earlier hold. Publication of v0.2.10 with the completed checklist/map changes is authorized. The earlier wind-barb v0.2.9 release was returned to draft; preserve its tag/artifacts and do not republish or overwrite it. Use a new version/tag for new releases. Future publication still requires the owner's instruction; do not treat this single release authorization as a standing instruction to publish every change.

## Checklists

Aircraft JSON definitions and family templates are in `src/data/checklists`. Read `docs/CHECKLISTS.md` before changing their schema or matching. Run the existing Node tests and frontend build. Keep unknown telemetry separate from a real measured OFF state. Never infer correct flap/performance settings from generic flap indices. These are simulation flows pending aircraft-specific pilot review; do not describe them as approved manufacturer procedures.

Preserve the existing signing identity, application identifier, saved settings and read-only simulator bridge. Do not overwrite or close a running ACARS flight for testing.

## v0.2.11 publication status — 7 December 2026
The owner requested proceeding with remaining ground data, installer and release tasks, but automatic approval review rejected the push/tag under the earlier publication hold. v0.2.11 is built and signed locally; explicit owner confirmation to publish v0.2.11 is pending. No remote push or tag creation ran. Do not retry publication through another method without that confirmation. Preserve the running app/flight, existing v0.2.10 assets and withdrawn v0.2.9 draft.
