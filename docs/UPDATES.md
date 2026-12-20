## v0.3.4-beta.1

In **Settings → App & support → App updates**, choose **Beta** to receive signed preview builds automatically. Stable is the default on each PC. The setting is shared by pilots using the same Windows account. Changing channel checks immediately. ACARS also checks on startup and every six hours.

Switching to **Stable** clears a queued preview and waits for a newer stable version. It keeps the installed app and saved settings. Updates install at a safe restart after flights are submitted. Finish all flights before installing manually.

This beta includes the flight workspace, booking, communications, cabin and replay previews. Use a test pilot for airline actions. If you install manually, choose Beta in Settings for future previews.

## v0.3.3-beta.1

**Public Windows beta** · Anyone can opt in. Finish and submit any flight, close ACARS, then download and run the Windows setup EXE from the release. The beta shares the installed app’s settings. Use a test pilot for testing. Airline actions can affect real bookings and balances.

- Try the phase-aware EFB, live performance, airport guidance and aircraft compatibility view.
- Explore bookings and positioning on supported airline servers, plus optional Hoppie communications.
- Review cabin events, interactive debriefs and improved recording recovery.

Simulator integrations and airline compatibility are still being tested. Keep Hoppie off when another client handles messages. This older build only checks stable releases. [Stable downloads](https://github.com/aorly/OpenSim-Acars/releases/latest) remain available.

## v0.3.1 security update — 9 December 2026

This release follows v0.3.0. It adds HTTPS tablet pairing with revocable permissions, a shell-free Windows link opener, validated AIRAC downloads, Windows credential storage, scoped native HTTP and a production CSP. Release actions are pinned to commit SHAs. The signing job requires a version-matched tag on the default branch and uses the GitHub **release** environment. A repository administrator creates the v* tag. The owner then reviews the tagged commit and release workflow in GitHub Actions and approves the release deployment to unlock signing. Published version tags are protected against updates and deletion. See [verification and deployment status](../SECURITY.md).

## v0.3.0 — 8 December 2026

- Unified tablet workspace on Windows and in the LAN browser. Pair a tablet using the QR code in settings. Compact and mini modes have been retired.
- Phase-aware ATC notes autosave on each device. Incomplete edits are retained separately from valid targets.
- Use flight plan suggestions and available airport data to select procedures, gates and taxiways. Preview suggested taxi paths or highlight a saved route on the airport map.
- Flight recovery now includes upload receipts and retries. Replay shows recorded evidence for rule events.

Taxi paths are simulator references only. Verify instructions, crossings and restrictions with ATC. Airport coverage depends on the airline server and recorded scenery.

Flight recovery is available from the shared toolbar in tablet mode. It distinguishes an interrupted flight from a frozen upload, retains upload attempts and specific errors, and retries the same report/payload without starting simulator tracking. The last 20 receipts are scoped to airline/pilot/demo. A verified report ID and detailed-recording acknowledgement are required; the receipt is saved before local cleanup, so interrupted cleanup does not refile. Unknown older pilot identity is labelled rather than inferred. Journal corruption and browser storage failures are preserved and surfaced; native previous-checkpoint recovery remains supported. No discard shortcut clears a flight without the existing flight workflow.

New rule events retain immutable manifest version/hash, original conditions, available readings/source and observed duration. Historical events do not borrow today's thresholds. Replay event selection seeks the recorded time and displays conditions, score impact and source; supported numeric trace columns get a ±60-second plot with the original threshold. Missing readings, unsupported columns and gaps stay explicit. Sampled timing does not establish a continuous match. Existing rule matching, points and severity are unchanged. The website receiver already stores complete rule_events; no website deployment was made for this batch.

Validation: 121 Node regression tests, 13 native tests, production worker/build and synthetic browser checks pass. Recovery pending/busy/interrupted/empty states, both themes, compact layout, demo filing/receipt and event seeking were checked. No real flight start, real report filing, simulator controls or Hoppie messages were used.

Communications preview · Receiver defaults to Off. Select Cockpit to leave the callsign to another client, or ACARS to poll Hoppie every 45–75 seconds. Use one receiver only. Requests to other stations and CPDLC replies require review and confirmation. Weather buttons explicitly request information. Oceanic requests use free-text telex. No clearance is applied automatically. History stores up to 150 messages per flight scope on this device. Uncertain delivery must be checked before manual resending. Test with simulated traffic before release. See https://www.hoppie.nl/acars/system/tech.html

## v0.2.11 published — 7 December 2026

Release: https://github.com/aorly/OpenSim-Acars/releases/tag/v0.2.11 (tag e53f7dc). GitHub Actions run 47866536505 succeeded. Public latest.json points to v0.2.11; downloaded NSIS/MSI signatures, approved signing identity and signed-version binding were independently verified, including rejection of modified bytes. The MSFS companion archive is attached. Existing v0.2.10 assets and withdrawn v0.2.9 draft remain unchanged.

The airline ground-layout feed is deployed and verified: LPPT returns 1 runway / 1,012 taxiway features / 92 stands; LSGG returns 1 runway / 1,698 taxiway features / 123 stands / 14 helipads. Source is recorded MSFS24 geometry, not an automatic taxi clearance. Authentication, invalid-code rejection and the original nearest-stand lookup remain compatible. The controller was backed up outside the public directory and its saved source was verified.

Checks: 105 Node tests, 12 native tests, production worker/build checks, signed local installers, successful CI release, public artifact verification and live read-only API checks. No full simulator acceptance flight or real safe-restart upgrade was performed. The running ACARS executable and current flight were preserved.

> v0.2.11 authorization — 7 December 2026: the owner explicitly requested publication (“done. publish”). The earlier hold is superseded for this version only. Preserve the published v0.2.10 assets and withdrawn v0.2.9 draft.

> Release authorization — 7 December 2026: the owner explicitly requested uploading the completed changes as v0.2.10. This supersedes the earlier hold for this release only. Keep the withdrawn v0.2.9 release as a draft and do not overwrite its tag or assets. Future publication requires the owner's instruction.

# Signed Windows updates

## Pilot behavior

Install v0.2.7 manually once from GitHub Releases. Earlier versions only offer a browser-based check. From v0.2.7 onward, ACARS checks at startup and every six hours and downloads a newer signed installer in the background. Downloads do not end flights. A verified package is retained in the app cache and installed on the next safe restart, or with Restart & install.

An active or starting flight blocks installation in the native layer. Any nonempty current, previous, next or legacy recording also blocks it, including a corrupt recording that needs recovery. Finish and successfully submit, or deliberately cancel through the normal flight workflow. Do not delete recordings to bypass this safeguard. Installation may show a Windows permission prompt and then reopen ACARS.

Preferences provides Check for updates. Download/service/signature failures remain visible and retryable; they are not reported as an up-to-date app. No GitHub token is stored in the app. The configured repository must be public, with published non-prerelease assets.

## Release pipeline

Use a new semantic app version in package.json/package-lock.json, brand.config.json, Cargo.toml/Cargo.lock and tauri.conf.json. Commit and tag vX.Y.Z. The Windows workflow tests recordings/profiles/native guards, builds installers, signs updater artifacts, publishes latest.json and attaches the MSFS companion. The feed prefers NSIS on Windows. Do not modify a published signed package or replace an existing version with different bytes.

Local maintainer build: npm run build:signed. On current main, npm run tauri build routes through the same protected-key helper; dev and other Tauri commands still use the standard CLI. CI receives TAURI_SIGNING_PRIVATE_KEY and TAURI_SIGNING_PRIVATE_KEY_PASSWORD through encrypted GitHub Actions secrets. Ordinary development uses npm run tauri dev. For a differently branded release, use that airline's repository, its own signing key and corresponding public key.

The embedded public key and mandatory signed-version binding must remain consistent across releases. Update packages are restricted to HTTPS release-download URLs in the configured repository; downloaded and cached bytes are verified before installer launch. Direct JavaScript updater permissions are intentionally absent, keeping installation behind the native flight guard.

## Key backup and recovery

The owner-approved signing identity was generated on 6 December 2026. A password-encrypted private key and its public key are outside the repository at C:/Users/andre/.tauri/opensim-acars/. The password backup is protected with Windows DPAPI for the current Windows user. No private key or password belongs in Git, logs, release assets or chat.

Preserve a secure, portable offline backup before reinstalling Windows or moving machines. Copying the DPAPI file alone is insufficient on a different Windows account/machine; the owner must arrange secure recovery of the password as well. Encrypted GitHub Actions secrets cannot be read back. Losing the signing identity means installed apps cannot trust a newly generated key: distribute a new manually installed bootstrap version rather than disabling verification.

The local signer helper decrypts the password only into process memory. Repository visibility changes must never expose private keys; the public key and benign signed test fixture are intentionally safe to publish.

These update signatures are not Windows Authenticode signing. Windows SmartScreen/reputation prompts remain possible.

## Validation and limits

Automated checks cover modified-byte rejection, trusted release sources, saved/corrupt journal blocking and the flight-start/install race. UI fixtures exercise downloading, ready, blocked, failed and browser-only states without executing an installer. A successful signed build and public release-feed check validate distribution; a later real-version upgrade remains an end-to-end acceptance check. Never simulate an upgrade by replacing production assets or interrupting a real flight.

## Saved preferences

From 0.2.8, general preferences use a stable, version-independent local key (opensim_acars_preferences_v1). The app identity remains org.opensim.acars and normal updates do not reset this storage. Theme, automation, audio, simulator, Discord, scenery folder, map visibility, regular window mode, pin and remember-key preference are restored at startup. Existing jgo_acars_creds_v1 and jgo_acars_hoppie_logon entries are retained, so already saved credentials and communications settings are not renamed or discarded. Earlier versions did not persist many general preferences, so previously unsaved in-memory choices cannot be recovered retroactively.

Settings → Aircraft & simulator → Airline connection edits the URL and masked API key. Save & reconnect verifies the new airline before committing it. Root site URLs use /api/v1/acars; custom paths remain intact. Connection changes are blocked while a flight is active, interrupted or awaiting submission. Remember API key is optional; when disabled on save, only the URL is retained. Storage failures are shown and do not claim a successful connection save. Updating is distinct from uninstalling or deliberately clearing app/browser data, which can remove saved settings.

## Recovering an interrupted release

The protected Windows job signs the installers and saves the release files as an Actions artifact for 14 days. The publish job uses that artifact ID and checks the existing tag against the package version. It searches the release list for unpublished drafts and uses the matching numeric ID. Existing public releases are never replaced.

If publishing fails, review the error and rerun only failed jobs while the artifact is available. The publisher checks uploaded file hashes before resuming the draft. It publishes only after all expected assets match. Keep tag restrictions and environment approval enabled. Older runs use the workflow stored at their original commit.
