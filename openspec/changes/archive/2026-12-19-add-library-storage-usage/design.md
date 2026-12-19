# Library storage measurement design

## Context

Each owner API binds one bucket, prefix, library, table, catalog and generation. The existing authenticated v2 router validates CONTROL. The client synchronizes on open, focus, reconnect and every minute while visible. Records include original size and ready 320 and 1280 preview descriptors. Photo-copy verifies encoded lengths but omits them from those descriptors. Gallery Trash changes metadata only. The changes reader expects a live media row and cannot reliably announce physical deletion.

## Goals / Non-Goals

Measure current object bytes across the open library, share the result, and give timely feedback between measurements. Keep browsing independent of measurement. Exclude billing, historical versions, per-filter totals, background workers and changes to the producer or its change stream.

## Decisions

### Bound the measurement to owner-controlled paths

Advertise an optional `storage-usage` capability from the existing library handshake. Reuse the owner key, authorizer, allowed origins, validated binding, standard identity envelope and no-store client. Add authenticated GET and POST at `/v2/storage-usage`. GET reads the summary only. POST requires the pinned catalog ID and generation and advances a due pass. Reject extra inputs, including path, bucket, token, totals and force flags. Preserve the existing authorization and incompatible-library responses.

Derive both prefixes from the server's existing root. Grant the Gallery role [s3:ListBucket with StringEquals on s3:prefix](https://docs.aws.amazon.com/AmazonS3/latest/userguide/amazon-s3-policy-keys.html) for exactly the configured bucket's `<root>media/` and `<root>thumbnails/v1/`. Retain existing object reads. List without a delimiter and count every current object under each dedicated prefix, including unreferenced objects and items in Trash. Sum Size as integers and count objects separately by prefix. Never return object names, S3 tokens or credentials. No download, bucket notification, new principal or central service is involved.

### Share one completed result and one recoverable pass

Use a strongly consistent point read in the current table under the existing library PK. Use SK `STORAGE#v1#<digest>` with a SHA-256 digest of the canonical JSON array of bucket, root, catalog ID and generation. Omit Browse keys. Gallery snapshots and photo-copy reads select MEDIA# rows. Keep CONTROL, revisions, receipts and catalog sequences untouched. The row contains a version, last completed result, optional working state and a short lease. Storage stays bounded regardless of library size.

Return the last complete result or null, server time, state (missing, fresh, due, running) and retry delay when busy. Include decimal strings for original and thumbnail bytes and counts, UTC completion time and the catalog sequence observed at completion. A zero result is valid. Server time determines eligibility. Never let a cached client timestamp force a pass.

1. On POST, return a result younger than 900 seconds without listing. Otherwise conditionally claim the observed row version with a unique 35-second lease, allowing first creation or expired lease takeover. Contenders reread and use the winner's status.
2. Start with originals, then thumbnails. Follow [ListObjectsV2 continuation tokens](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html) even for short pages. Process at most ten pages of up to 1,000 objects per call. Bound SDK retries and cancellation to a 20-second work budget inside the 28-second Lambda timeout. Save phase, next token, sums, counts and start time together. Reject malformed sizes, missing or repeated progress tokens and unexpected prefixes.
3. Condition every checkpoint and release on lease identity and version. Recheck ready CONTROL and binding before publishing. Replace the completed result and clear work atomically only after both prefixes finish. Never publish partial sums. A lost response resumes the committed checkpoint or sees a fresh result. A failed claim cannot overwrite a newer pass.
4. On transient failure keep the prior checkpoint and completed result. Release the lease when possible, otherwise let it expire. Restart from zero on invalid continuation or a pass interrupted for 15 minutes. Apply a shared retry delay after errors, starting at one minute and doubling to 15 minutes. No autonomous retries.

### Let the visible gallery drive progress

Render a matching cached measurement on open. Store completed results only when device caching is enabled, in the existing local store under the connection ID, catalog ID and generation namespace cleared by Forget. Keep estimates in memory. Ignore older results in concurrent tabs. With caching disabled or unavailable use memory only.

When online and visible, read shared state on open, return to visibility and reconnect. While fresh, use the local clock corrected by the server time and elapsed time. At 15 minutes, use a visible-page timer and the existing refresh hooks as a fallback. POST only when missing or due. Continue immediately after a successful partial checkpoint. Respect busy and retry delays, with one request in flight per client. Recheck visibility and session before each request. Stop chaining on hide, lock, switch, disconnect or close. A dispatched request may finish its bounded work. Ignore late responses from other sessions. Never use the service worker or a scheduler for measurement. Refresh capability discovery on reconnect after offline startup.

### Estimate from comparable catalog states

After a complete sync, compare unique media IDs, sizes and ready preview counts against the preceding complete state for this session. Use changes newer than the measurement sequence. Add or subtract known original bytes and multiply the change in ready variants by the last measured mean bytes per thumbnail, rounded to whole bytes. Without samples use only known bytes. Clamp each subtotal at zero. Deduplicate replays by ID and sequence. Metadata edits, Trash, restore, filtering, incomplete snapshots and initial indexing contribute no deltas.

Apply a removal only when confirmed against a comparable complete membership set. On sync gaps discard uncertain estimates and rebuild the baseline. A newer measurement replaces estimates through its sequence. Retain only demonstrably later changes. Skip ambiguous deltas around in-flight measurements. Direct S3 changes and silent physical deletion are corrected on remeasurement. Never invent a deletion from a missing page or build a new deletion feed.

### Show age independently of estimated size

Use a compact header button with decimal units (1 GB = 1,000,000,000 bytes). Hover, focus or tap reveals both subtotals, measurement time, age and status in high contrast. Mark estimates with ≈ and accessible text. Before the first result show measuring or unavailable. Keep the old value during refresh or failure, with offline or retry status as applicable.

For age in seconds set each RGB channel to round(179 × clamp((age − 120) / 780, 0, 1)). Update smoothly while visible and recompute on return. This reaches #B3B3B3 at 900 seconds. Preserve the age across estimates, rereads, failures and reloads. Provide a high-contrast focus and hover state and respect forced colors because the requested pale endpoint has low contrast against the header.

## Risks / Trade-offs

At target scale a full pass typically needs 15 API advances with full batches. Repeated usage incurs proportional list costs. The lease limits concurrent work. Server-side pagination avoids an unbounded Lambda call. A catalog-only sum misses unknown preview sizes and orphaned files. Event processing would require background infrastructure. Concurrent S3 writes can span pages, so a pass measures over an interval and later passes reconcile drift.

## Rollout and rollback

Deploy the owner API policy and capability first with owner approval, then publish the compatible site through the existing release process. No setup fields, migration or producer handover are required. Older sites ignore the capability. New sites hide the feature for older APIs. Access denial or unavailable storage leaves normal gallery features usable. Preserve key rejection and pin mismatch handling. Roll back by publishing the previous compatible site and reverting the API policy and routes. Inert summary rows need no cleanup for correctness.
