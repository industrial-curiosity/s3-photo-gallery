# Permanent Trash deletion tasks

## 1. Shared contract and authorization

- [x] 1.1 Align docs/gallery-v2.md, docs/photo-copy-handover.md and fixtures with unconditional lock use and no coordination flag. The producer handover is in the photo-copy docs folder.
- [x] 1.2 Remove permanentDeleteKeyIds validation and configuration. Grant version listing and exact-scope version deletion on every owner API stack. Keep website-only deployment unchanged.
- [x] 1.3 Use ordinary connector verification for all purge routes and capability discovery. Remove the special permission bit and producer flag check. Keep identity checks and update the hosted notice and consent handling for ordinary keys.

## 2. Owner API and synchronization

- [x] 2.1 Extend changes, snapshots, signed reads and edit conflict checks for removal, re-import and missing-row races before enabling any purge.
- [x] 2.2 Implement bounded immutable manifest admission, digest checks, paginated progress, pending discovery and durable retries in the existing library partition.
- [x] 2.3 Remove the coordinatedMediaWrites predicate from transactional claims. Preserve ready identity, generation, sequence, revision, Trash and lock conditions, atomic removal and receipts.
- [x] 2.4 Implement exact-key version enumeration, bounded deletion and empty verification with attempt fencing, error classification, continuation and atomic completion.
- [x] 2.5 Package the handlers and SDK commands through the existing API build and exercise the packaged proxy entry point.

## 3. Gallery

- [x] 3.1 Apply sequenced removals to memory and IndexedDB, reconcile snapshots, invalidate stale loads and history, and update viewers across tabs.
- [x] 3.2 Add authorized Trash menus, selection and whole-library controls. Freeze revisions after sync and confirm count, scope, estimated bytes and irreversibility.
- [x] 3.3 Persist confirmed work outside undo, continue manifests sequentially, display per-item outcomes and recover after reload or key changes without crossing libraries.
- [x] 3.4 Invalidate interim totals and reconcile verified cleanup through existing shared usage refresh.

## 4. Documentation

- [x] 4.1 Update docs/operations.md and docs/gallery-design.md for normal connector authorization, key rotation, trust, version permissions, recovery, rollback and the older-writer limitation.
- [x] 4.2 Revise docs/local-verification.md to document owner testing on the chosen library with older writers stopped, one file, two selected files and Empty Trash.

## 5. Verification and release gates

- [x] 5.1 Update API, packaged proxy, authorizer and stack tests for standard credentials, key rotation, revoked or foreign requests, no flag, unconditional lock contention and scoped version permissions. Retain paging, replay, race and re-import coverage.
- [x] 5.2 Extend client, manager and browser checks for confirmation and cancellation, filtered Empty Trash, offline and stale tabs, device loss, cache eviction, undo exclusion and usage reconciliation. Exercise 50,000 targets and interruption across manifest boundaries.
- [x] 5.3 Run npm run build, npm run test and the documented browser checks. Run npm run test:stacks and npx cdk synth with both website-only and owner bindings. Inspect npx cdk diff for the intended stack with authorized access and check role scope and resource retention.
- [x] 5.4 Owner performs the live check with older writers stopped until all cleanup finishes. Verify one file, two selected files and all remaining Trash, including hidden items. Check count, versions and markers, sync and unrelated active media. No agent deployment or live deletion is authorized.

## Verification record

On 2026-12-22 the revised single-key implementation passed the build, lint, 1 Jest test and 110 Node tests. The tests cover ordinary connector authorization and rotation, unflagged v2 catalogs, atomic lock and revision checks, synthetic S3 version cleanup, recovery and a 50,000-item journal. Chromium passed at 1280 and 390 pixels, including hosted trust, cancellation, filtered Empty Trash and cross-tab removal.

The packaged API check and CDK synthesis passed for site-only, API-only and combined deployments. A read-only template diff against the configured family stack showed only Gallery Lambda code and metadata and the Gallery role policy changing. The owner template limits version listing to the library media and thumbnail prefixes and version deletion to originals and the two thumbnail sizes. No bucket or table replacement appeared.

The owner confirmed that the [live Trash deletion test](../../../../docs/local-verification.md#owner-check-on-the-chosen-library) passed. The final build, 1 Jest test and 112 Node tests also passed. The agent performed no deployment or live deletion.
