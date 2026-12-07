# OpenSim ACARS agent notes

## Release hold (owner instruction, 7 December 2026)

Do not publish a new version until the owner explicitly requests publication. Do not publish the v0.2.9 draft, create/push release tags, or upload release assets. Local edits, tests and local builds are allowed. The wind-barb v0.2.9 release completed immediately before the hold instruction and was returned to draft; the latest published release was confirmed as v0.2.8. Do not undo that hold based on older publication instructions.

## Checklists

Aircraft JSON definitions and family templates are in `src/data/checklists`. Read `docs/CHECKLISTS.md` before changing their schema or matching. Run the existing Node tests and frontend build. Keep unknown telemetry separate from a real measured OFF state. Never infer correct flap/performance settings from generic flap indices. These are simulation flows pending aircraft-specific pilot review; do not describe them as approved manufacturer procedures.

Preserve the existing signing identity, application identifier, saved settings and read-only simulator bridge. Do not overwrite or close a running ACARS flight for testing.
