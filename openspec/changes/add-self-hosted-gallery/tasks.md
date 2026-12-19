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

- [x] 4.1 Build local connector management, public trust prompt, encrypted persistence, lock, switch and cross-tab forget.
- [x] 4.2 Generate the UTC-stamped manifest and complete immutable shell. Implement safe activation and cache rollback.
- [x] 4.3 Test release throttling across tabs, failed checks, offline resume and the exact twelve-hour boundary with a controlled clock.
- [x] 4.4 Build staged IndexedDB synchronization and worker search with gap recovery, quota handling and incomplete-result indicators.
- [x] 4.5 Implement preview caching, bounded prefetch, eviction, playback renewal and no-persistence mode.

## 5. Manager parity

- [x] 5.1 Implement responsive pagination, view restoration, album and duplicate groups, filters, ordered sorts and exact totals.
- [x] 5.2 Implement editor fields, suggestions, keyboard controls, stable fullscreen navigation, orientation and unsaved edit prompts.
- [x] 5.3 Implement independent Trash, cross-page selection, resumable bulk edits, conditional history and conflict resolution.
- [x] 5.4 Run the branch regression matrix in desktop and mobile browsers including slow connections and concurrent tabs.

## 6. Verification and release

- [x] 6.1 Document installation, trust, connector rotation, device privacy, costs and rollback in the existing docs structure. Keep entry guidance concise.
- [x] 6.2 Run npm run build, npm run test and npx cdk synth for each topology. Review npx cdk diff against authorized targets before any deployment.
- [ ] 6.3 Rehearse both writers with isolated credentials and disposable resources after authorization. Verify v1 denial, replay, interrupted conversion, original integrity and reversal.
- [ ] 6.4 Benchmark 50,000 items, index lag, write contention, quota and transfer. Record p95 first previews and warm page times against the design targets.
- [ ] 6.5 Before an approved pilot, validate owner DNS, TLS, API and bucket preflight, absence of publisher traffic under self-hosting and standard connector behavior.

## Verification notes

The [one-off rehearsal](../../../docs/gallery-rehearsal.md) passed on 18 December 2026. The [mock verification guide](../../../docs/local-verification.md) records browser and performance results. The browser matrix covers desktop and mobile Chromium viewports, synthetic network delays and simultaneous tabs. Real device codecs and pending producer previews remain separate checks.

- 6.3 covers more than the verified fresh v2 two-writer path. Legacy rejection is covered locally. The producer lacks a completed resumable v1 conversion and reversal workflow. Its agent received gallery-v2-rehearsal.md. Keep conversion tests mocked.
- 6.4 has local 50,000-row measurements, simulated contention, stale hits, quota eviction and separate preview timings. End-to-end results for a representative populated library and live index lag are unavailable. The one-off AWS run is complete. Do not schedule further live load tests.
- 6.5 requires the pilot site's DNS, certificate, configured bucket and API. The disposable API and S3 CORS checks passed. No pilot deployment was authorized.
