# Self-hosted gallery work plan

## 1. Contract and interoperability

- [x] 1.1 Compare the producer handover and all four fixtures at 5d858cc with bfbd53d and record the removal of hasUnset.
- [x] 1.2 Capture the approved source, album, capture-day and decoder rules in the proposal handover.
- [x] 1.3 Pin the updated fixtures in gallery tests and implement lossless catalog decoding, validation and key generation.
- [x] 1.4 Test Unicode normalization, large copy numbers, date offsets, extension retention, duplicate hashes and all four Trash combinations.

## 2. Deployment and authentication

- [x] 2.1 Split CDK selection into API, site and combined deployments with explicit per-library bindings and retained imports.
- [x] 2.2 Add private static delivery, optional certificate and DNS configuration and exact-origin CORS instructions.
- [x] 2.3 Build local key generation, verifier rotation and the Lambda authorizer with redacted failures and restricted roles.
- [x] 2.4 Implement library validation and test revoked keys, wrong bindings, malformed requests, sibling partition denial and preflight.

## 3. API and consistency

- [x] 3.1 Implement bounded Browse queries, full cursors, capture-day filtering, validated base reads and single-asset retrieval.
- [x] 3.2 Implement snapshot and ordered change endpoints with generation checks and interrupted-sync tests.
- [x] 3.3 Implement conditional mutations, index maintenance, merge conflicts and revision-safe receipt replay.
- [x] 3.4 Implement batch preflight, chunk progress and recovery. Test 640 items, duplicate delivery, lost responses and later producer edits.
- [x] 3.5 Implement batched signed reads for thumbnails, video ranges and originals with strict key validation.

## 4. Installable client

- [x] 4.1 Build local connector management, public trust prompt, encrypted persistence, lock, switch and cross-tab forget. Keep the selected connector and open state per tab. Automatically resume eligible sessions after trust and identity checks while respecting Lock, Forget and canceled switches.
- [x] 4.2 Generate the UTC-stamped manifest and complete immutable shell. Implement safe activation and cache rollback.
- [x] 4.3 Test online reloads, interrupted installation, offline resume and background checks across tabs at the six-hour boundary. Update tools/browser-check.mjs to require direct gallery return across reloads, independent library choices in two tabs, credential prompts when needed and safe recovery after Lock, Forget or rejected access.
- [x] 4.4 Build staged IndexedDB synchronization and worker search with gap recovery, quota handling and incomplete-result indicators.
- [x] 4.5 Implement preview caching, bounded prefetch, eviction, playback renewal and no-persistence mode.

## 5. Manager parity

- [x] 5.1 Implement responsive pagination, view restoration, album and duplicate groups, filters, ordered sorts and exact totals. Expose the existing media type filter in the toolbar and test composition and restoration.
- [x] 5.2 Implement editor fields, suggestions, keyboard controls, stable fullscreen navigation, orientation and unsaved edit prompts.
- [x] 5.3 Implement independent Trash, cross-page selection, resumable bulk edits, conditional history and conflict resolution.
- [x] 5.4 Run the branch regression matrix in desktop and mobile browsers including slow connections and concurrent tabs.
- [x] 5.5 Add fixed page sizes and missing-label filters. Verify restoration, grid anchoring, last-page overlap and independent label filters.
- [x] 5.6 Add local manual duplicate groups, unlink, undo and redo. Test automatic matches, cross-page selection, reload, forgotten data, disabled caching and storage failures.
- [x] 5.7 Load originals in editor and fullscreen. Verify card menus, labeled overlays, draft retention, media errors and centered rotation. Swap thumbnail controls only. Verify centered video lengths, bounded metadata reads, unavailable media and desktop and mobile controls.
- [x] 5.8 Prefill shared labels, distinguish mixed categories and partial tags, and save only intentional per-item changes.
- [x] 5.9 Verify mixed-label editing, explicit removal, validation, history and draft recovery in unit and browser checks.
- [x] 5.10 Align with photo-copy through 1354464. Test mixed-tag promotion and explicit removal, selection from the editor, tab restoration, completed batches and partial retries.

## 6. Verification and release

- [x] 6.1 Document installation, trust, connector rotation, device privacy, costs and rollback in the existing docs structure. Keep entry guidance concise.
- [x] 6.2 Run npm run build, npm run test and npx cdk synth for each topology. Review npx cdk diff against authorized targets before any deployment.
- [ ] 6.3 Rehearse both writers with isolated credentials and disposable resources after authorization. Verify v1 denial, replay, interrupted conversion, original integrity and reversal.
- [ ] 6.4 Benchmark 50,000 items, index lag, write contention, quota and transfer. Record p95 first previews and warm page times against the design targets.
- [ ] 6.5 Before an approved pilot, validate owner DNS, TLS, API and bucket preflight, absence of publisher traffic under self-hosting and standard connector behavior.
- [x] 6.6 Cover owner configuration import, key choices, release compatibility and reviewed shared-bucket CORS updates in operator docs and tests.
- [x] 6.7 Update manager guidance, validate the OpenSpec delta and run the integrated local checks. After implementation, revise docs/operations.md, docs/gallery-design.md and docs/local-verification.md for the shared media menu and tab-specific library resume. Document media type, video metadata reads and distinct control positions.
- [x] 6.8 Test interrupted catalog states locally, measure cached navigation with 50,000 synthetic items and assert self-hosted browser requests avoid the publisher.

## Verification notes

The toolbar type filter, combined filters, restored choice, thumbnail control swap and centered 1:05 WebM label passed in Chromium at 1280 and 390 pixels across all thumbnail sizes. Local tests covered duration formatting, the three-read limit, rapid reentry, offline transitions, failed reads, cleanup and reuse. Build, 48 automated tests and all stack layouts passed. CDK diff showed only website assets and release changes.

Chromium passed at 1280 and 390 pixels for the shared media menu, keyboard dismissal, draft protection, concurrent and failed moves, Restore and Undo. Reload checks passed for independent tab choices, offline access, canceled switches, Lock, cross-tab Forget, changed identity and rejected credentials. The operating guide, design and local verification guide reflect these behaviors.

The delta covers the original proposal at bfb4c47, implementation 03d5568, session, release and CORS updates f1d45f2 and the current manager and bulk editing changes. On 19 December 2026 the build, 46 automated unit and integration tests, both Chromium widths, the local benchmark and synthesis for all topologies passed. The read-only template comparison showed only website asset and release updates. No deployment was performed.

The [one-off rehearsal](../../../../docs/gallery-rehearsal.md) passed on 18 December 2026. The [mock verification guide](../../../../docs/local-verification.md) records browser and performance results. The browser matrix covers desktop and mobile Chromium viewports, synthetic network delays and simultaneous tabs. Real device codecs and verification of a populated owner library remain separate checks.

- 6.3 covers more than the verified fresh v2 two-writer path. Legacy rejection is covered locally. The producer lacks a completed resumable v1 conversion and reversal workflow. Local API tests deny edits and signing while building, on rollback to v1 and on generation mismatch. They verify recovery when the pinned v2 binding returns. Keep conversion tests mocked.
- 6.4 has local 50,000-row measurements, simulated contention, stale hits, quota eviction and measured cached page changes at both viewport widths. End-to-end results for a representative populated library and live index lag are unavailable. The one-off AWS run is complete. Do not schedule further live load tests.
- 6.5 requires the pilot site's DNS, certificate, configured bucket and API. The disposable API and S3 CORS checks passed. The local connector matrix passed with no publisher requests during self-hosting. The owner limited this pass to local verification plus CDK diff. Pilot DNS, TLS and live preflight remain unverified.
