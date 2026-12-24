# Phone backup design

## Context

The [proposal](proposal.md) extends a single-library owner API. Today [the stack](../../../../lib/s3-photo-gallery-stack.ts) grants media reads and scoped version deletion. [The authorizer](../../../../handlers/auth/index.mjs) returns a Boolean. [The API](../../../../handlers/gallery/index.mjs) signs reads and has a 28-second invocation limit. [The viewer](../../../../static-website/library.mjs) can verify cached photos up to 10 MiB. Neither cache hits nor gallery search prove a backup.

The [v2 contract](../../../../docs/gallery-v2.md) and [writer handover](../../../../docs/photo-copy-handover.md) govern concurrent writers. The sibling photo-copy checkout at 264d494 defines table creation in internal/catalog/table.go, locking in writer.go, configuration in preview_settings.go and encoding in thumbnail.go. Migration in app.go currently reads the settings at job start but does not initialize missing settings in storage.

## Goals / Non-Goals

Support a trustworthy answer for each **selected file** using an owner-operated PWA and ordinary S3 features. Prioritize missing files, preserve recoverable progress and keep the original independent of previews. No desktop agent, provider registration, background service, native deletion, complete camera-roll inventory or cloud-library synchronization. Manual selection remains available for media outside the camera gallery.

## Decisions

### 1. Reuse the owner deployment

Extend the existing API configuration with an opt-in uploads flag, absent meaning disabled. Advertise `phone-backup` and `thumbnail-settings` on the authenticated library when enabled. Hide only unsupported actions on older APIs. Keep API-only, combined and static-only layouts. Static hosting has no access to owner infrastructure. The optional publisher's JavaScript could read selected files, local queue details and credentials and authorize uploads. Extend the existing trust notice and ship all processing assets from the selected origin.

For a fresh library, extend the local setup tool with a new-library path beside producer JSON import. Collect account, region, library, prefix and trusted HTTPS origins. Generate and persist a distinct catalog ID and the existing key/verifier pair locally without clobbering prior files. Use a separate retained storage stack only for new libraries. Create a private encrypted versioned bucket with public access blocked and a deletion-protected on-demand table with string PK/SK and a KEYS_ONLY Browse index on string browsePK/browseSK. After the table and index are active, the operator tool conditionally seeds CONTROL under `LIBRARY#<library>` with schemaVersion 2, generation 1, sequence 0, ready state and that catalog ID. On rerun validate the exact binding and never reset an existing catalog. Feed outputs into the normal API configuration. No custom initialization Lambda.

For an existing destination, reuse the bucket, table, index, prefix and identity. Validate the expected owner, ready CONTROL, active Browse and current CORS. Preserve the existing origin review and readback process in [media-cors.mjs](../../../../tools/media-cors.mjs). Add PUT and necessary signed content and checksum headers for the configured origins and expose ETag and checksum responses. Preserve GET, HEAD, Range and unrelated rules. A rejected change leaves manual configuration possible. No wildcard credentials or bucket-wide public access.

Extend the existing API role only for the bound original and preview paths, multipart operations, checksum reads, version-specific verification when applicable and the single configuration key. Support exact-key prefix listing to distinguish absent configuration from denied reads. Keep purge permissions separate from upload operations. The operator can use a prefix-scoped incomplete multipart lifecycle rule. Offer it for review on shared buckets because it can affect other writers. Never expire published objects or alter unrelated lifecycle rules. Explicit cancellation and resume-time reconciliation work without that rule.

After deployment, retrieve Endpoint and the matching private key through the existing connection tool. Connect, confirm the empty or existing library, select Phone backup, choose a file, review the count and cost warning, upload, then retrieve the published original through the normal download action.

### 2. Make the phone responsible for the queue

Use the native multi-file picker from the menu. Do not assume any persistent photo permission, camera-roll membership, original format or local residency. Use a bundled incremental SHA-256 implementation in a local web worker, reading bounded slices. Declare js-sha256 directly, using the 1.1.0 version tested during exploration, and include it in the versioned offline shell. The same ordered bytes feed the whole-file hash and each part hash. Revalidate changed or reselected input before reuse.

Use one screen with **Choose files**, automatic checking and **Back up files**. Preselect missing files. Keep progress, errors, retries and successful results in place. Show **Backed up** or **Already backed up** with **View in gallery** using the current media ID regardless of sort and filters. Preserve capture dates and keep recent results available across reopening. Collapse prior activity and label attempts separately. Report file access, unsupported input, processing and transfer failures separately, keeping raw exceptions private. Query current MEDIA by whole-file ID in bounded batches, independent of the loaded pages, filters and stale indexes. Group byte-identical transfers but retain every selected occurrence for comparison. Never infer equality from filename, payload hash or preview. Show per-file progress, failed and pending reasons, retries, pause, cancel and separate history. Show total selected bytes and potential AWS charges without asking for owner permission. No application file size ceiling. Admit work incrementally with two active files and one part per active file. Avoid reading large files fully into memory.

Use [the existing IndexedDB local store](../../../../static-website/storage.mjs) with connector, endpoint binding, catalog ID and generation. Persist selection descriptors, hashes, job and operation IDs, part acknowledgements and checkpoints, not complete originals, temporary URLs or new copies of credentials. Isolate tab runners with a conditional claim and reconcile duplicate requests server-side. Protect active work during automatic updates using the existing safe reload checks. Flush durable progress before allowing a reload. Reauthenticate on resume and request reselection if necessary. Report quota failure and loss of unsent local entries explicitly. History lasts until cleared or evicted and never proves present device contents. Forget clears local data across tabs. Lock and switch suspend processing. Neither action deletes S3 data.

### 3. Keep transfer authority in the existing API

Extend the authorizer to pass the verified key identifier, never its secret. All valid owner keys are eligible. Bind jobs to that identifier, the configured library and catalog generation. A new key can start a new scan and reuse published matches. Revocation blocks further operations under the old key. Discard late client responses after a session change.

Under the existing authenticated /v2 proxy use these proposed operations. Require explicit catalog ID and generation on mutations. Reject unexpected fields, path overrides and inconsistent state. Use bounded pagination and no-store responses.

| Operation | Result |
| --- | --- |
| POST /v2/uploads/check | Strong per-ID classification, current object evidence and comparison reasons |
| POST /v2/uploads | Idempotent admission by client operation ID, file ID, size, safe filename, kind and validated metadata. Return opaque job ID, part plan and settings snapshot |
| GET /v2/uploads and GET /v2/uploads/{job} | Authorized outstanding jobs and current progress, including uncertain completion |
| POST /v2/uploads/{job}/parts | Issue short-lived signed part PUTs bound to upload, target, ordinal and expected SHA-256. Record returned part receipts in bounded batches |
| POST /v2/uploads/{job}/advance | Reconcile, finish, verify or publish the next bounded step. Return current phase and continuation |
| POST /v2/uploads/{job}/cancel | Conditionally stop before completion, abort outstanding transfers and report any completion already claimed |
| GET and POST /v2/thumbnail-settings | Read settings and ETag or conditionally save validated settings for this library |

Use non-indexed UPLOAD# records in the existing library partition. Prefix by generation and key ID for paged recovery. Keep a small job record with state, operation digest, original identity, initial removal sequence, upload handle, expected part count, settings, result and version. Page part manifests separately below item and transaction limits. Use conditional transitions and versioned claims, as in [storage scans](../../../../handlers/gallery/usage.mjs). Keep immutable publication evidence, remove transient manifests after terminal reconciliation and handle expired uploads on resume. Existing valid receipts win over retries. Reject changed payloads under reused IDs. No S3 events, shared-bucket subscriber, webhook, queue, scheduled processing or polling while closed.

### 4. Let S3 hold and assemble parts

Use [native multipart uploads](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html) under the final content-addressed key. For files below 100 MiB use one signed part. Otherwise start at 16 MiB and increase to stay within [S3 limits](https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html). Slice large parts further for hashing. Upload Blob slices directly. This costs extra requests on small files compared with a signed PutObject but prevents a delayed browser PUT from independently publishing or resurrecting an original. Apply the same completion control to preview writes. The existing API alone initiates, completes or aborts. Grants never carry the connector header. Exclude secrets, signed URLs and filenames from diagnostics.

Declare SHA256 composite checksums at initiation. Compare each S3-validated checksum with the expected part digest. Save part numbers, lengths, checksums and ETags from successful responses. Reconcile paginated ListParts on resume, retransmitting any part missing a trustworthy receipt. Never use a listing alone as a completion manifest. Complete only consecutive parts covering the intended length in the recorded order with the expected total size and If-None-Match *. Use the SDK to parse [completion errors even under HTTP 200](https://docs.aws.amazon.com/AmazonS3/latest/API/API_CompleteMultipartUpload.html). Store a job correlation token as object metadata for recovery, never as integrity proof.

A timeout can precede S3 completion. Record intent before dispatch. On reentry check published receipt, current version, metadata and checksum evidence before retrying. A competing existing object requires verification and reuse or a visible conflict. Reinitiate after a confirmed conflicting write only when absence and current authorization are established. Abort only this job's incomplete uploads. Never infer failure from a lost reply or issue destructive cleanup on uncertainty.

### 5. Separate integrity, identity and recoverability

The authenticated device supplies the catalog's lowercase whole-file SHA-256 and must be trusted to compute it honestly. S3 validates the transferred parts. [A composite multipart checksum](https://docs.aws.amazon.com/AmazonS3/latest/userguide/checking-object-integrity-upload.html) cannot independently certify the catalog ID. Neither an ETag nor user metadata alone suffices. This design addresses accidental corruption and interruptions. It cannot protect a library against a malicious owner client deliberately lying about the ID.

Compare the expected ordered checksums and part lengths with S3's completed object attributes, paging parts as needed. Check size, current version and exact key. Retain compact evidence bound to the job, immutable version and catalog identity. For earlier uploads reuse evidence only while that same version is current, or compare a stored full SHA-256 or matching part checksums using the original boundaries. If versioning is absent, require current comparable checksum evidence or repeat verification. Never reuse a stale receipt across removal and reimport.

For inconclusive legacy matches, offer an exceptional check with a read-cost notice. The device computes an ordered manifest of bounded range hashes during a full local hash pass. The API reads matching S3 ranges under a pinned version or If-Match guard, comparing every range, offset and length with the manifest. Checkpoint the next offset and manifest identity before the 28-second timeout. Resume on user activity. Require exact coverage, matching local whole-file ID and unchanged remote identity. This avoids serializing hash internals or downloading the original to the phone. A definite mismatch is a conflict, never an invitation to overwrite. Unavailable local input requires reselection.

Before cleanup, recheck online authorization, active MEDIA, storage identity and access via the normal signed original path with a fresh small range request. A failed read, changed version, missing data or Trash blocks cleanup. Offer full download for inspection. Display verification time and invalidate review on changes, reconnect or return from another app. No guarantee survives subsequent owner deletion.

### 6. Publish safely alongside photo-copy

Record the current REMOVED# sequence at admission. Incomplete multipart parts are invisible. Before completion claim `WRITE#<id>` with absent-lock and ready identity checks, validating removal sequence and current MEDIA. Never hold a lock while waiting for file selection or normal part transfer. If another producer wins, verify its bytes and preserve edits, visibility, dates, albums and extensions. Never automatically restore Trash. Reject stale jobs after a purge. A new deliberate import uses the new removal sequence.

Keep ownership through final object checks and the catalog transaction. Atomically create MEDIA with the existing Browse keys, fresh revision, sequence, CHANGE and receipt, advance CONTROL conditionally, finish the job and release the owned lock. Handle counter races by rereading state. Reconcile ambiguous results from receipts and CHANGE. Pending or failed previews never block a verified original. Publish slot updates under the same locking protocol with a fresh revision and change, merging the latest row. Use normal synchronization on all devices.

A crash can leave an object before catalog commit. Resume the same journaled job, verify the exact object and finish once. Preserve mismatched bytes for owner review. Never steal a lock based on age. Expose interrupted finalizations to the owner for reconciliation after the original writer has stopped, including revoked-key recovery. Avoid silent deletion or indefinite automatic retries.

### 7. Produce compatible previews on the device

Read the single S3 object `<prefix>/<library>/configuration/thumbnails.json` through the API at Settings open and job start. Match photo-copy's strict 4096-byte JSON with exactly four integer fields.

| Field | Default | Inclusive range |
| --- | --- | --- |
| thumbnailSize | 256 | 96–320 |
| thumbnailQuality | 65 | 1–100 |
| previewSize | 1024 | 400–1280 |
| previewQuality | 75 | 1–100 |

Only confirmed absence selects defaults. Distinguish denied reads from absence using a narrowly scoped exact-prefix list when necessary. Never silently replace malformed or inaccessible configuration. Save all four values with If-None-Match * on creation or If-Match on update. Read back and compare. On conflict retain edits, show the latest values and require an explicit resave using the new ETag. Last successful save wins without device clocks. Keep Settings separate from local cache and display-size controls. Freeze settings for started work, refresh before new jobs and explicit repairs. Leave ready derivatives unchanged.

Preserve original bytes and filename. Identify photo and video containers from the data, including JPEG, PNG, WebP, HEIC/HEIF, MOV, MP4 and WebM. Reject unrelated input, distinguish an unsupported decoder from a failed transfer and keep any uncertain source for comparison. Resolve the timestamp locally using the policy below. Start with the filename as title within existing limits. Never invent source paths, albums, approval or payload hashes.

Use local image decoding or a video frame near one second with first-frame fallback. Fit within the requested bounds without enlargement after intrinsic orientation. Leave display rotation separate. Encode WebP with quality divided by 100. Verify format and decoded dimensions, and at 100 require a lossless bitstream and a pixel match to the resized source. Use a placeholder and retryable error on missing codec, wrong output or failed verification. No silent PNG fallback, server codec or new script origin. Keep recipe 1 and the existing 320.webp and 1280.webp slots under `thumbnails/v1/<id>` with actual dimensions, SHA-256 and `webp-v2-<size>-<quality>` compression markers for photo-copy. Verify occupied slots before adopting them. Never overwrite different bytes.

#### Resolve the best available timestamp

Apply the [same priority order](specs/gallery-phone-backup/spec.md#requirement-best-available-media-timestamp) on desktop and mobile during bounded file inspection. Validate actual calendar days, clock ranges, offsets and supported precision. Reject empty, impossible and placeholder values, including uninitialized movie header times. A missing or unusable offset alone does not invalidate a usable local capture time. Preserve valid original fractions and offsets exactly. Do not attach an unrelated offset or infer the camera zone from the uploading device.

Read EXIF DateTimeOriginal and its associated offset and subseconds, and explicit QuickTime creation metadata first. Fall back to appropriate embedded dates including MP4/MOV mvhd creation times in either header version and general EXIF DateTime. Accept only recognizable camera filename patterns with complete date and time components. Use the selected File.lastModified instant last, preserving millisecond precision and identifying it as an estimate. It may reflect an export. Never synthesize a new current time. If all candidates fail, request a manual date and time inline for that file only.

Keep the v2 offset-bearing date format. For an unzoned wall time retain the literal clock fields with a zero offset for deterministic indexing and persist an explicit unknown-offset flag. Treat that normalized instant as approximate. A known instant without a local zone, such as modification time, can be represented in UTC. Sort by the existing normalized Browse key and filter by the preserved calendar day. Display the source beside the date, keeping the normal two-step flow.

Persist the resolved date, source and offset certainty with the queue entry and operation, including recovery after loss of local storage. Carry these through admission, publication and gallery reads. Keep the shared dateOrigin vocabulary of recovered, manual and unknown. Use recovered for automatic choices, manual for explicit input and reserve unknown for legacy items. Store details as optional backward-compatible metadata bound to the date. Clear obsolete estimates on manual correction and ignore stale details after a different writer changes the date. Preserve valid existing timestamps on duplicate matches and preview repair.

Validate new original dates before admission and again before publication. Reject the v2 unknown instant even with an alternate spelling. For older interrupted jobs with no usable date, require reselection or manual resolution before publication, reconciling already stored bytes and preserving idempotency. Explain when an older client needs to refresh. Existing undated catalog items remain readable. This change does not run a backfill, alter photo-copy, add external lookups or require server-side media decoding.

### 8. Guide cleanup without claiming camera-roll access

Offer original inspection and selected-file totals. A browser can prove only the supplied representation. Only in **Free up space**, automatically check current access and explain why the user should compare uncertain originals even after a successful backup. A picker filename, extension or plausible resolution cannot confirm completeness. Guide the user to compare unmodified exports, paired still and video, motion data and edits as applicable. Keep an unresolved item separate. A user confirmation of completeness is a manual judgment, never an automated proof.

On iPhone explain Photos and iCloud propagation. On Android distinguish Delete from device from deleting a synced Google Photos item. Neither platform's bulk free-space tool knows this selection's S3 status. Match only reviewed items manually, avoid bulk deletion by date and rescan afterward. Never infer removal from an omitted selection or claim estimated bytes are actual reclaimed storage.

## Risks / Trade-offs

- Foreground processing uses phone CPU, memory and battery. Browser suspension pauses further requests. Restart and quota recovery require retaining or reselecting the original.
- Direct final keys avoid staging copies and a second bucket. Incomplete parts cost storage until completion or abort. A completed orphan may appear in storage totals before publication. Conditional writes and the journal protect existing objects.
- S3 storage, versions, multipart operations, API and Lambda requests, DynamoDB and optional readbacks are billable. Existing deployments add no idle worker or queue. No fixed dollar estimate applies across owner regions, file distributions and retries. A compromised owner key can generate costs. Revocation stops new grants but issued URLs last until expiry.
- Device codecs vary. Local Chromium checks matched a synthetic stream over 5 GiB and produced JPEG and WebM previews. HEIC and HEVC/MOV failed browser decoding. A quality-100 synthetic round trip matched pixels. These checks establish the need for fallback, not mobile compatibility or AWS acceptance.

## Migration Plan

1. Publish operator guidance and the producer handover. Request conditional creation of defaults on first migration, automatic reuse thereafter and explicit conflict review. Leave producer implementation in its own repository.
2. With explicit owner deployment authorization, select new storage or verify the existing binding. Review scoped grants and bucket rules, deploy the enabled API and release the capability-aware PWA. No catalog rewrite or live migration is implied.
3. Exercise an isolated upload, interruption, second-device retrieval and comparison before relying on cleanup. Use synthetic inputs. Keep all device media intact during tests.
4. To reverse, stop admissions and signing, reconcile claimed completions, abort abandoned multipart transfers and preserve verified data and receipts. Remove upload-specific permissions and managed CORS changes only after reconciliation. Retain storage, prior configuration and unrelated bucket rules. Older clients continue to browse.

## Open Questions

No outstanding product decision for this proposal. Actual device picker fidelity, browser suspension, configured bucket policies and IAM behavior remain deployment-specific acceptance checks. A failed or unavailable check leaves the affected file unconfirmed. No live account, physical device or producer release is assumed.
