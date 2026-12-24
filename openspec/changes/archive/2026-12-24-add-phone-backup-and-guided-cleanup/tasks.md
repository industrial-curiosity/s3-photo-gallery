# Phone backup implementation tasks

## 1. Shared contracts and fixtures

- [x] 1.1 Extend the synthetic v2 fixtures and contract tests with whole-file IDs, changed bytes under the same name, same bytes under different names, Trash, removal and reimport, exact dates and unknown fields.
- [x] 1.2 Add shared valid, missing, malformed and stale thumbnail configuration fixtures, including both quality boundaries, expected compression markers and the 320 and 1280 slot dimensions.
- [x] 1.3 Define and test the API request and response shapes, operation identities, state transitions, retry reasons and verification evidence described in [the design](design.md). Cover timestamp source and offset certainty, old clients, invalid dates and retry identity in the upload contract.

## 2. Owner setup and authorization

- [x] 2.1 Add the optional uploads setting through the local configuration, stack selection, Lambda environment and advertised capabilities. Preserve current defaults and static-only builds.
- [x] 2.2 Implement the new-library storage stack with retained private versioned S3 and protected on-demand v2 DynamoDB with Browse. Add stack assertions for retention, isolation and reuse of existing destinations.
- [x] 2.3 Extend the local operator workflow to create a stable binding, conditionally initialize CONTROL after readiness, recover partial setup and reuse the private key and endpoint handoff. Test collision and wrong-account handling.
- [x] 2.4 Extend the existing authorizer and API dispatch with verified key identity, feature checks, explicit pinning and scoped IAM. Test every valid key, revocation, foreign job attempts, stale generations and disabled deployments.
- [x] 2.5 Extend managed CORS review and readback for signed transfers. Support scoped incomplete-transfer cleanup for fresh storage and document optional shared-bucket lifecycle review. Test preservation of unrelated rules, refusal and races.

## 3. Shared thumbnail settings

- [x] 3.1 Add authenticated GET and POST for the exact per-library S3 configuration key. Validate all four fields, distinguish absence from denial, condition writes on ETag and verify the saved document.
- [x] 3.2 Extend Library settings with the two size and quality pairs, lossless explanation, Restore defaults, Save, retry and side-by-side conflict review. Preserve device-local settings and reject late responses after switching.
- [x] 3.3 Exercise initial defaults, save races in both directions with the producer fixtures, invalid input, missing permission and settings changes between jobs.

## 4. Transfer, verification and publication

- [x] 4.1 Implement bounded current-state lookup, job admission, journal and part records, paged recovery and idempotent claims in the pinned library. Keep transient records out of Browse and normal change feeds.
- [x] 4.2 Implement direct signed part PUTs with declared SHA-256, validated receipts, adaptive part sizing, paginated reconciliation, grant renewal, retry, cancellation and abort. Cover single-part and multipart inputs.
- [x] 4.3 Implement conditional assembly under the shared writer lock, checking removal sequence, ordered lengths and digests. Reconcile timeout, embedded errors, competing creation and orphan objects without destructive recovery.
- [x] 4.4 Compare current S3 attributes against expected evidence, persist version-bound verification and implement the exceptional range comparison with checkpoint recovery. Test same-size corruption, missing parts, changed versions and normal-path absence of full GETs.
- [x] 4.5 Publish active v2 metadata, Browse keys, CONTROL sequence, CHANGE and receipt atomically with job completion and lock release. Cover counter contention, duplicate clients, photo-copy, Trash, purge, delayed requests and interrupted release. Require a usable timestamp for every new original, persist its source compatibly and verify Browse, date filters, second-device reads, duplicate matches and manual date protection.
- [x] 4.6 Implement independently retryable preview publication and metadata merge with slot verification, revision checks and normal gallery synchronization. Preserve originals and unrelated edits on failure.
- [x] 4.7 Provide owner recovery for abandoned or revoked-key jobs, including safe reconciliation of claimed finalizations. Test disabling uploads and restarting without granting new upload authority to revoked credentials.

## 5. Phone workflow

- [x] 5.1 Add the capability-aware menu and accessible multi-file picker, Choose files and Back up files in one continuous list, missing files preselected, inline progress and exact View in gallery actions, count, bytes and cost notice.
- [x] 5.2 Bundle incremental hashing and bounded media metadata parsing in the local release. Produce the whole-file identity and ordered part or exceptional range hashes. Test large synthetic input, empty, unavailable and unsupported files, processing errors, safe recovery messages and reselection mismatches. Replace the missing-offset rejection in test/phone-media.test.mjs. Cover the full precedence order, conflicting and malformed dates, offset-free EXIF, day boundaries, MP4/MOV header versions, camera filenames, file modification time and unavailable previews.
- [x] 5.3 Implement local image and video poster generation using job settings. Verify WebP format, orientation, no enlargement, lossless mode, dimensions and digest. Preserve undecodable originals with comparison warnings.
- [x] 5.4 Persist the scoped foreground queue, progress and recent outcomes separate from collapsed earlier attempts. Connect direct transfer and advancement with bounded concurrency, retries, cancellation, resume and fresh job recovery after device storage loss. Preserve the chosen timestamp and source across retries, changed file attributes, restart and server recovery. Reconcile incomplete legacy jobs without undated publication.
- [x] 5.5 Integrate tab coordination, Lock, Forget, safe updates and offline recovery. Exercise two libraries, concurrent tabs, interrupted persistence, stale responses and automatic reload during transfer.
- [x] 5.6 Offer Free up space separately with automatic online recovery checks, original inspection, manual comparison and platform-specific cleanup guidance. Exclude uncertain items from confirmed totals. Support repeat selection without claiming deletion or offering a device delete action.
- [x] 5.7 Show the timestamp source, uncertainty and correction path in backup and gallery views. Offer inline manual entry only when all automatic sources fail. Test that other files proceed independently and corrections replace stale estimates.

## 6. Documentation and producer coordination

- [x] 6.1 Update docs/gallery-design.md, docs/gallery-v2.md and openspec/config.yaml for optional gallery ingestion. Reconcile openspec/strategies/gallery-uploads.md with the adopted architecture and preserve producer compatibility. Document timestamp priority, source fields, unknown offsets and compatibility with existing photo-copy records.
- [x] 6.2 Extend docs/photo-copy-handover.md with the configuration fixtures, conditional migration initialization, explicit conflict review, compression markers and writer interoperation. Keep producer edits outside this change.
- [x] 6.3 Document setup, costs, key authority, trust, recovery, CORS, lifecycle and rollback in docs/operations.md. Review the entire README under documentation-structure, keep onboarding brief and link the operator instructions. Obtain approval before any significant restructuring. Explain estimated dates, manual corrections, legacy undated records and client upgrade behavior.
- [x] 6.4 Extend docs/local-verification.md with synthetic browser, physical phone, original comparison and isolated owner acceptance procedures. Include safe manual review instructions and leave real media intact. Add desktop and phone timestamp comparisons against known fixture values, including timezone changes and picker exports.

## 7. Verification and rollout

- [x] 7.1 Run npm run build, npm run test and npm run test:stacks. Verify enabled and disabled layouts, policy boundaries, retained resources and unchanged shared-library configuration. Verify the revised date contract and publication tests.
- [x] 7.2 Run npm run test:browser with synthetic cross-origin transfers, two sessions, interrupted and reordered replies, unsupported codecs, accessibility, release updates and an existing 50,000-item library. Assert the actual stored and displayed dates and source on both viewport sizes through restart and synchronization.
- [x] 7.3 Run npx cdk synth and inspect npx cdk diff for the selected owner target using the authorized read-only comparison workflow. Check resource retention, CORS scope, published assets and absence of background infrastructure.
- [ ] 7.4 Check picker fidelity, edits, paired files, optimized storage, suspension, reselection and large transfers on iPhone and Android with disposable media. Record browser and installed-PWA differences without deleting anything. Compare embedded and picker timestamps with the source library for JPEG, HEIC, MP4 and MOV.
- [ ] 7.5 Obtain explicit owner authorization before any deployment or live migration. In an authorized disposable library verify first upload, resumable multipart recovery, independent second-device byte comparison, duplicate handling, settings interoperability and rollback. Record actual outcomes separately from local checks.

See the [verification record](verification.md) for local evidence and outstanding owner and device checks.
