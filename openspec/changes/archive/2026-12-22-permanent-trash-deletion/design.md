# Permanent deletion design

## Context

The manager patches cloudTrashed and records reversible edits. The owner role can list and read media. The changes endpoint resolves historical edits against current MEDIA rows, so simply deleting a row breaks catch-up. Photo-copy enables versioning, uploads before saving metadata and can repair previews separately. A revision check alone cannot protect a concurrent upload.

## Goals / Non-Goals

Reclaim the selected cloud media across versions and converge connected galleries. Leave local files, approval, unrelated albums' other assets, catalog backups and prior downloads alone. One whole-file ID can belong to several albums. Removing it affects all its memberships. No permanent re-import suppression, general object deletion, scheduled purge or secure erasure of historical metadata.

## Decisions

### Use the existing library connector

Preserve the existing verifier map and key rotation. Every valid connector for the library can delete and recover using the same credential it uses to browse. Remove the proposed permanentDeleteKeyIds option and permission bit. Keep the Lambda authorizer on all routes, identity and generation checks, exact origins and strict input validation. Advertise permanent-trash-deletion on GET /v2/library for every authenticated connection to a ready supported API. Only the gallery API needs to implement the capability. Neither reporting it nor claiming an item depends on a producer flag. Warn hosted users that the publisher can exercise the full authority of their normal key.

Extend the existing Gallery role on every owner API stack with s3:ListBucketVersions restricted by requested library media and thumbnails/v1 prefixes and s3:DeleteObjectVersion on those objects. Require enabled versioning as a producer setup invariant. No ordinary DeleteObject, version reads, retention bypass or browser AWS credentials. Keep the existing authorized proxy, deployment names and 28-second function. Shared role access increases impact of handler compromise. A separate worker would isolate rights but adds orchestration and deployment overhead.

### Confirm a fixed set

Require online, current sync and no unresolved local writes for the targets. Use Trash card and editor menus, selection toolbar and a distinct Empty Trash action. Derive Empty Trash from the complete local index through a fresh watermark, ignoring paging, filters and selection. Refuse incomplete enumeration. Freeze unique IDs with exact revisions, catalog, generation and library. Confirm the library name, all-album impact, count, estimated current bytes and irreversible action. Explicitly warn when hidden items are included. Cancel sends nothing. Never queue offline, include later arrivals or create undo entries.

Journal confirmed targets in the existing library namespace before sending. Use sequential manifests of at most 640 items and 1 MiB, up to 79 full-size-or-smaller manifests for 50,000 ordinary IDs at the count limit. Fail before sending if journaling fails. Resume with the same IDs after reconnect or reload. Stop dispatch on library switch, revocation or closing the app. Bound each server step to 20 seconds with abort deadlines and limited concurrency. Client continuation avoids a queue, scheduled work and unbounded Lambda duration at the cost of needing a connected client.

### Record progress in the existing table

Use authenticated POST /v2/purges with pinned identity, random manifest ID and ordered unique ID/revision pairs. Persist the canonical digest and immutable targets before processing, splitting below DynamoDB item limits. Use numbered chunks under a manifest prefix with a conditional ready header after all chunks match. Repeat submission resumes matching content and rejects ID reuse with different content. POST /v2/purges/{id}/continue advances bounded work. GET /v2/purges/{id} returns paged per-target states and counts. GET /v2/purges lists unfinished manifests for recovery after device loss. Use a PENDING# sort-key prefix under the existing library partition, scoped by catalog and generation. Use strong queries with cursors, no scan or new index. Remove the pending pointer on terminal completion and retain replay receipts. A different authorized device can finish submitted manifests. Unsent selections lost with local data require fresh confirmation.

For each target apply the following state transitions.

1. Strongly read and validate MEDIA. A missing, active, changed or busy target is skipped with a reason. Never rebase. In one conditional transaction check ready CONTROL and advance sequence, claim the shared per-ID writer lock, delete the exact trashed MEDIA revision and occupied category/tag slots, append a fresh removal CHANGE, record latest removal sequence under REMOVED#id and mark the target pending cleanup. Keep shared suggestions. At most 51 facet operations plus six other actions fit the [transaction limits](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html). Retry sequence contention against fresh state. Read the target receipt after ambiguous commits before taking another action.
2. Logical removal is irreversible at claim. Reject edits, Restore and new URL issuance for absent media. Existing signed URLs can remain usable until physical removal or expiry. Show pending and blocked cleanup outside the disappearing cards. Use conditional attempt tokens and leases for continuation. Only the current attempt can advance checkpoints. Recheck lock ownership after listing before issuing exact-version deletes. A delayed retry can only address versions from that attempt. Never reclaim a released lock on replay.
3. Once all three keys are verified empty, atomically record success, release the matching lock and update manifest progress once. Keep failures visible with a retry action, including after device changes. Never restore a partially deleted row. No lock expiry that lets an upload overlap unfinished deletion.

### Remove only gallery-owned versions

Derive exactly media/&lt;id&gt; and thumbnails/v1/&lt;id&gt;/{320,1280}.webp beneath the configured prefix and library from validated whole-file IDs. Never trust stored arbitrary paths. Use [ListObjectVersions](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectVersions.html) per exact-key prefix with strict key equality. Include versions and delete markers, including explicit legacy null version IDs. Reject missing IDs, malformed pages or nonadvancing pagination. Follow both markers across unchanged pages. After each bounded batch restart listing from the beginning so a deleted cursor cannot skip work. Preserve the current version or marker until older versions have been cleared to avoid exposing previous content.

Send [DeleteObjects](https://docs.aws.amazon.com/AmazonS3/latest/API/API_DeleteObjects.html) with explicit key/version pairs only, at most 1,000 per call. Inspect individual errors even on HTTP success. Re-list after uncertain results, retry throttling with bounded backoff and report permission, retention or MFA barriers for owner action. An already empty key is complete. Recheck all exact keys before success. Never delete prefix neighbors. Enumeration and verification scale with keys and versions, not bucket size. Three populated keys per item can require at least 300,000 list calls for 50,000 items including verification. Reuse final empty reads. Benchmark request volume, latency and throttling with synthetic pages.

### Synchronize and reconcile

For each changes page resolve the latest MEDIA or removal by sequence using consistent reads, retrying races. Return an explicit deleted state with ID and sequence for absent rows backed by a matching or newer removal. Unexplained missing rows remain sync gaps. Preserve contiguous positions and existing snapshot recovery. A newer re-import wins over a delayed removal. The removal record supports replay only and never vetoes creation. Fresh snapshots omit deleted rows.

On a newer removal evict the scoped index entry, original and thumbnails, invalidate pending loads, URLs, selections and obsolete history, close or advance viewers and update counts. Commit the watermark with the local removal, invalidate stale tabs and reconcile caches on snapshot replacement. Guard late writes by library and sequence. Offline devices converge on reconnect. Never replay old edits onto a new incarnation, including via field-level rebasing. After a removal, require exact revisions for writes to that ID unless the base sequence demonstrably postdates removal.

Estimate current bytes using known originals and available thumbnail averages. Label exclusions for unknown thumbnails and historical versions. On logical removal invalidate affected estimates. On verified success request the existing shared measurement through its lease and freshness rules. Reconcile once against current objects. Never subtract historical bytes from current-object totals or claim exact billing savings.

## Risks / Trade-offs

A writer that uploads without coordination can race the last delete. Reserve WRITE#id in the same library partition for both producers and purges, using conditional ownership before any upload, repair or metadata save through completion. Producer conflicts defer work. Recover abandoned producer locks only after confirming the writer has stopped. No automatic timeout can prove an upload stopped. After release the same hash can be uploaded immediately. The gallery always uses the lock. An older producer ignores it, so keep all such writers stopped from before confirmation until cleanup and retries finish. Concurrent operation requires lock-aware writers. No permanent denial list or readiness flag is needed.

## Migration Plan

1. Hand over lock ownership, removal records, fresh revisions and compatible refresh to photo-copy. Preserve versioning and exclusive library prefixes. No media rewrite or new service.
2. Update sync readers and refresh older tabs. Review the version permissions and publisher trust impact before deploying the owner API with approval. Keep existing verifiers and use normal onboarding for new libraries. Reconnect with the usual key. Website-only deployment grants no storage rights.
3. The owner will test on their chosen library with older writers stopped. Record the intended IDs before each step. Delete one file, then two selected files, then all remaining Trash. Confirm each count, verify all versions and markers are gone, and check unrelated active files survive. Empty Trash includes filtered-out items. No disposable library is required.
4. For rollback, stop new submissions and drain pending cleanup before removing the purge routes and version permissions. Revoke compromised connectors using ordinary rotation. Preserve removal-aware readers, locks and receipts across interruptions. Rollback cannot restore deleted bytes.
