# OpenSim ACARS security review

Reviewed 9 December 2026. Scope covers the Windows desktop client, the tablet EFB on the LAN, external data requests, local credential storage and the GitHub updater. The baseline was the published v0.3.0 tag at 97f9dbc plus the current working tree, which also identifies itself as 0.3.0. Clearance writes and automatic network D-ATIS are pending local features. Production airline servers, GitHub account settings, Windows firewall rules and installed pilot machines were outside this source review.

## Remediation in the working tree

The following changes were made after the baseline review. The published v0.3.0 installer predates them.

| Area | Local implementation |
| --- | --- |
| External links | The native command parses HTTP(S) URLs, rejects embedded credentials and control characters, and opens the URL using the Windows ShellExecuteW API directly. |
| Tablet permissions and transport | TLS protects every connection. Verify the SHA-256 fingerprint on the desktop before accepting the certificate. Short-lived, one-use invites are redeemed for Secure, HttpOnly, SameSite=Strict device cookies. Desktop users grant viewer or editor access and can revoke a device. Stop clears pairing, clearances and private snapshots. |
| JSON parser | Cargo.lock now resolves serde_json 1.0.157. An exact-version OSV recheck of all 498 locked registry entries found only the chrono maintenance advisory. |
| AIRAC packs | Airline keys are attached only for same-origin HTTPS downloads. External packs require a SHA-256 digest. Redirects are rejected. Downloaded and expanded sizes, cycle and coordinates are checked before cache replacement. The cache is scoped by airline origin. |
| Credentials | The Windows client migrates existing remembered keys to Credential Manager. Browser preference storage holds the airline URL. Hoppie submits the logon and message in a POST body. |
| Renderer and native HTTP | Production CSP limits script, frame and worker sources. Native requests enforce airline operations, public-service hosts, headers, methods, response and request sizes, and redirect policy. A custom airline requires native Windows approval. |
| Connection pressure | The tablet listener admits up to 16 concurrent handlers, bounds headers and clearance payloads, and enforces a 15-second deadline across the TLS connection. |
| Release signing | GitHub Actions dependencies are pinned. The signing workflow checks the tag version and default-branch ancestry, disables persisted checkout credentials and targets the release environment. Repository-side protection and secret access are separate deployment controls. |

A local TLS connection test checks certificate identity and denies unpaired flight-data access. Request-handler tests cover one-use invitations, separate viewer/editor permissions and revocation. An isolated Windows Credential Manager fixture checks save, read and delete. AIRAC regression tests cover credential scope, digest failure, size and invalid geometry. Physical iPad trust setup and simulator responsiveness under sustained load still need validation.

On 9 December 2026, GitHub confirmed active rules for v* tags. Only repository administrators can create them. A separate rule blocks tag updates and deletion with no bypass actors. The release environment admits v* tags and requires approval by the repository owner, who can approve their own release. Administrator bypass is disabled. Both signing secrets are scoped to that environment and their repository-wide copies were removed. The next authorized release will exercise this approval and signing path end to end.

## Baseline findings and closure criteria

| Priority | Finding and exposure | Required change and verification |
| --- | --- | --- |
| High | **Windows external links cross a shell boundary.** The native opener accepts an HTTP(S) prefix and passes the supplied link to the Windows command interpreter. The desktop can receive links from the configured backend. Opening an untrusted link could allow shell interpretation under the pilot’s Windows account. This code exists in the published tag. | Parse the URL, restrict schemes and open it through a shell-free OS URL handler. Test valid encoded report links and rejection of malformed input. |
| High | **Tablet access trusts every reachable LAN device.** While enabled, the server listens on all IPv4 interfaces over plain HTTP. Published v0.3.0 serves flight data and received messages without device authentication. The pending build also includes the clearance token in that readable flight snapshot. A reachable device can obtain the same editing authority as the intended iPad. Origin checking provides no device identity. | Require explicit pairing before returning private flight data. Give each paired device revocable access and grant edit permission separately. Protect transport on shared networks. Test that an unpaired device cannot read flight data or write notes, a paired tablet can reconnect, and stop/unpair invalidates access and clears cached private state. |
| High | **A locked JSON parser has outstanding advisories.** Both builds lock serde_json 1.0.154. The resolved graph enables raw_value. The pending network detector deserializes external JSON into Value. A parser crash during tracking can interrupt recording. Reachability of each advisory through every ACARS input was not established. | Update to at least 1.0.157 or a later compatible patched version, review lockfile changes and rerun advisory, parser, recording and recovery checks. |
| Medium | **AIRAC downloads can carry the airline API key outside its intended origin.** The client takes the pack URL from bootstrap, attaches the key and caches decoded content. The download path does not verify the advertised hash, enforce a decoded-size limit or check the pack’s cycle before caching. Exposure depends on the URL, redirects and browser request policy. | Send credentials only to the configured HTTPS airline origin. Fetch approved external packs without airline credentials. Bound compressed and expanded sizes and validate metadata and digest before replacing the previous pack. Test same-origin, external, corrupt and oversized packs. |
| Medium | **Credentials persist in renderer-accessible storage.** Remembered airline API keys and configured Hoppie logons are stored in WebView local storage. Hoppie requests also put the logon and message in the request URL, which URL-level diagnostic logging could retain. HTTPS protects transport. | Move remembered secrets to the Windows credential store, migrate and clear old values, use POST for Hoppie, and verify that forgetting a key removes it across restarts. Check diagnostic exports and errors for redaction. |
| Medium | **Renderer compromise would expose a broad native HTTP interface.** The production WebView config defines no CSP. The native HTTP command accepts caller-selected URLs, headers and methods and buffers complete responses. Script execution in the renderer is a prerequisite for abusing this bridge. This review did not establish an injection vulnerability. | Introduce a production CSP compatible with the map worker and replace arbitrary native requests with operation-specific destinations, methods, body limits and redirect rules. Verify maps, SimBrief, weather, Hoppie and configured airline access. |
| Medium | **Tablet connections have no global concurrency ceiling.** Each accepted connection starts a native thread. Per-read timeouts and the clearance body-size cap limit individual operations, while many connections can still contend with flight recording. | Bound concurrent handlers and enforce a deadline for the complete request. Verify telemetry and journal responsiveness under a bounded local concurrency test. |
| Medium | **Release signing depends on mutable GitHub Action references.** The release workflow uses moving tags, including for the action receiving the updater-signing secret. Compromise of a referenced action could affect signed releases. | Pin release actions to reviewed commit hashes and protect the signing environment and release tags. Verify a signed test build with the existing public key. |

### Evidence

- Windows link handling and native requests are in `src-tauri/src/lib.rs`, functions `open_external_url` and `native_http_request`. Renderer policy is in `src-tauri/tauri.conf.json`.
- Tablet binding, HTTP handling and clearance state are in `src-tauri/src/tablet/mod.rs`. The desktop snapshot, clearance token and Hoppie preference persistence are in `src/App.tsx`.
- AIRAC download and caching are in `src/engine/airacCache.ts`. Airline key storage and Hoppie transport are in `src/services/preferences.ts` and `src/services/hoppieService.ts`.
- Rust versions are in `src-tauri/Cargo.lock`. The update verifier and release workflow are in `src-tauri/src/updates.rs` and `.github/workflows/release.yml`.

## Dependency checks

The npm registry audit reported zero advisories. An OSV exact-version query across all 484 registry package entries in Cargo.lock returned four advisories. Three affect serde_json. The fourth classifies chrono 0.4.45 as unmaintained. Track chrono as a maintenance decision. Advisory matches describe affected versions and require feature and input-path review.

- [serde_json stack overflow when parsing untrusted Value input](https://osv.dev/vulnerability/RUSTSEC-2026-0650)
- [serde_json RawValue validation](https://osv.dev/vulnerability/RUSTSEC-2026-0649)
- [serde_json map-key error handling](https://osv.dev/vulnerability/RUSTSEC-2026-0659)
- [chrono maintenance advisory](https://osv.dev/vulnerability/RUSTSEC-2026-0543)

## Controls and verification

All 133 JavaScript tests and 15 native tests passed. Existing tests cover rejection of modified updater bytes, repository URL restrictions, installation blocking for saved recordings, bounded support export, and rejection of a previous flight’s clearance token. These checks cover specific controls. These results describe the original audit. See the remediation table above for subsequent changes.

The updater requires a signed version and checks package signatures before installation. The app restricts its configured airline connection to HTTPS with a local development exception. The support exporter selects fields and bounds output size. The signing key was not accessed for this review.

## Operational guidance

For the published v0.3.0, use tablet mode only on a trusted private network. For the hardened local build, pair only devices you control and revoke their access when finished. Keep the listener off public Wi-Fi and avoid forwarding its port.

Verify the hardened installer on the target simulator PC and tablet before distribution. Record a finding as closed only after the change and its verification are complete. No production probing or live pilot transmissions were part of this audit.
