# A bring-your-own photo gallery

Design targets · 18 December 2026 · See the [implementation and verification status](gallery-rehearsal.md).

## Product boundary

One static application can manage several independent libraries on a device. Each owner runs the data plane in their own AWS account. The publisher runs only the optional static distribution at photos.industrialcuriosity.com. No gallery accounts, registration, connector database, telemetry, central proxy, cross-account roles or publisher backups. Use the identical deployment and connector flow for the author's first 50,000 items. Favorites, link sharing and private collections are future work. A connector secret conveys full control and must never serve as a share link.

    Publisher or owner static origin ── application files ──► browser
    Browser ── owner credential ──► owner API Gateway ──► Lambda ──► owner DynamoDB
    Browser ◄── short-lived signed GET ── owner Lambda
    Browser ── direct media GET / Range ──► owner private S3
    Owner's local photo-copy ── verified originals, derivatives and catalog ──► same storage

### The trust decision

The static host normally receives asset requests, including network metadata such as the visitor's IP. It gets no application data by design. However, whoever can replace hosted JavaScript can read any credential available to that code, query the API and read the responses. This includes locally encrypted keys once unlocked. CORS, a service worker and integrity hashes delivered by that same host cannot remove that power.

**Fully self-hosting the PWA, API and storage is the recommended use of this repository.** Serve a reviewed, pinned release from an owner-controlled origin. Publish reproducible artifacts and checksums. Review releases before promoting them to that origin. Self-hosted clients check only their own site for updates and never contact the publisher.

Anyone willing to trust the publisher can instead deploy the API alone and use https://photos.industrialcuriosity.com. Require explicit public-origin configuration in the API and bucket. Before accepting a connector key on that site, explain that current and future hosted code can access credentials, cached data and connected libraries. Offer the self-hosting guide and require acknowledgement. Installing the public PWA retains that trust relationship.

## Deployment and connection

1. photo-copy provisions a private bucket and v2 catalog. The [shared contract and agent handover](photo-copy-handover.md) defines the exact keys, attributes, concurrency conditions, thumbnails, conversion and fixtures. Agree it before migrating at scale.
2. This repository exposes independent API and static website stacks. Support API alone, API plus owner site, and website alone for the public distribution. Accept existing region, bucket, table, prefix, library and exact allowed website origins as deployment inputs. Resolve certificate and DNS only for a website. Verify hosted zone control and certificate coverage before releasing the public domain. Removing stacks must leave imported resources intact.
3. Default to one API deployment per library, including several in the same account. Bind the Lambda role to one prefix pair, table, index and library. Permit reads of originals and thumbnails, catalog reads and conditional metadata/index writes. No original writes, deletion, AWS credentials in the browser or client-supplied resource names. Constrain facet deletion to internal validated operations. Distinct library names or distinct tables are required to avoid collisions.
4. Generate an owner-held random 256-bit connector secret locally. Install only a verifier digest in the owner deployment. Never put the raw key in stack outputs, templates, CLI arguments, logs or URLs. Display the endpoint as a stack output. Allow two key IDs during rotation, revoke separately and default to no authorizer caching. Use an API Gateway HTTP API with Lambda authorizer checking the bearer secret in constant time on every protected route. Apply throttles and redact request bodies, headers, signed URLs and media metadata. Reject redirects for authenticated calls. [AWS advises against using usage-plan API keys as authorization](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-api-usage-plans.html).
5. Allow unauthenticated preflight only for configured origins, methods and headers including Authorization and If-Match. Configure S3 GET/HEAD CORS for the same origins, Range and required response headers for video and browser caching. Have the owner review a merged CORS configuration for existing buckets. Preserve other rules. CORS is a browser control, never the permission check.
6. Add a connector with label, HTTPS endpoint and key. Authenticate GET /v2/library to read catalogId, generation, schema, capabilities and sequence. Verify a real preview when possible. Distinguish empty catalog, invalid secret, incompatible schema, offline, denied S3, missing derivative and CORS configuration. Never send a saved key to an edited endpoint. Require fresh pairing if identity changes.
7. Keep an array in localStorage with random connector IDs, endpoint, label, pinned catalog identity and optionally the encrypted key. Recommend session-only keys by default. For remembered access use passphrase-derived encryption with random salt and authenticated encryption with fresh nonce per save. Never save the unlock secret. [OWASP describes the localStorage exposure](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html). Treat cached photos and metadata as sensitive device data too. Offer a no-persistence mode on shared devices.
8. Bundle dependencies locally. Disallow third-party scripts, frames, analytics and remote fonts. Render all catalog values as text. Restrict network destinations to owner origins where known. Public builds accepting arbitrary endpoints have weaker network restrictions. Suppress referrers. Clear secrets, history and outstanding reads on lock. Forget removes all connector storage across tabs. Warn that device removal does not revoke a copied key or already signed URL.

## Installable PWA and release lifecycle

Follow sudoku/static-website/sw.js, js/update-checks.mjs and its build-version-display and periodic-service-worker-update-checks specs with these gallery rules.

* Stamp the page header and worker cache name (gallery-shell-<build>) from one UTC YYMMDD.HHmm build value. Prevent two different published builds sharing a timestamp. Include a standalone manifest, versioned icon filenames, styles, scripts, workers and offline entry page in an explicit same-origin precache list. Install only a complete build. Keep the previous build usable on failure. Deploy the manifest last.
* Serve the installed shell cache-first, a deliberate change from Sudoku’s network-first refresh. Register on initial install, reuse the registration on reopening and bypass the HTTP cache for worker updates. Never intercept connector requests, authorization headers, signed URLs or media in the shell cache. Offline launch shows the shell and available local data subject to device unlock, with stale status and writes disabled.
* **At most one application-initiated live update attempt per 12 hours per installation**, across all tabs and libraries. Count initial registration as the first attempt. Evaluate locally on launch, resume and every 30 seconds while visible. Skip while offline. Atomically claim the interval in shared IndexedDB before starting the request. Recheck inside the transaction. A failed network attempt consumes the interval. Keep last success separately. If scheduling storage fails, suspend automatic checks and indicate the problem. A sleeping device checks when next active. Library refreshes have their own schedule.
* Browsers can independently check the registered service worker. Publish each release at an immutable worker URL such as /sw-261218.1200.js with immutable asset URLs. At the scheduled check fetch the same-origin release manifest without HTTP caching and register the named worker at the same root scope only when the build changes. Keep previous worker URLs available. Never use an unsolicited worker event to fetch a new application release. The interval governs application requests, not browser maintenance.
* Compare the installed page and waiting version via GET_BUILD_VERSION. Activate a matching worker silently. For a different release show Sudoku’s opaque refresh control, never force a reload. Resolve drafts and finish or checkpoint pending batches before accepting. Coordinate across open tabs, send SKIP_WAITING and reload on controller change after acceptance. Retire only obsolete gallery shell caches once unused. Preserve connector settings, update timestamps, pending operation IDs, catalogs and thumbnails through upgrades. Keep schema migrations separately versioned.
* Verify two tabs racing at startup, 11:59:59 versus 12:00:00, failed checks, offline resume, interrupted precaching, matching and differing versions, delayed activation during an edit and zero publisher requests in self-hosted mode.

## Compatibility findings from photo-copy 5d858cc

**Hold shared migration until both writers pass isolation and round-trip tests.** The [producer review](gallery-v2.md) and [synthetic vectors](gallery-v2.json) are unchanged snapshots of that revision. These clarifications take precedence over the initial handover. The vectors describe expected behavior, not a working v2 implementation.

* A v1 Save can replace the entire item while satisfying the revision condition. Require a new table, separate credentials and a negative test using the old writer. Pin catalogId and generation at setup and check both on every write. Verify the active Browse schema before connecting. Test denial of adjacent library prefixes, scans and writes outside the intended table. Both writers are trusted within a library partition.
* Preserve unknown attributes inside and outside data, including nested objects. Reject inconsistent IDs, object keys or revision mirrors. Every mutation, including preview repair and Trash, gets a new revision. Track the common base, merge disjoint fields and prompt on overlapping edits. Recompute facets against the latest row. Never base a write on a projected index result. Keep dateOrigin (manual, recovered or unknown) and date together. Protect manual and unclassified legacy dates from automatic repair.
* Keep original timestamp strings including offsets and fractions. Build UTC index keys at nanosecond precision. Preserve decimal strings for copy numbers and use lossless counters with 20-digit padded change keys. Reject overflow. Interpret absent rotation as zero and null tags as empty. Match Go normalization, including the 50-input limit before deduplication and UTF-8 byte ordering.
* Keep workspace Trash and approval private. Use one asset per file hash, union verified album memberships across workspaces, preserve missing contributions and require explicit removal. Distinguish unknown from empty. Use the lowest copy number per normalized album and deterministic label. Keep media-payload-v1 for duplicate grouping only.
* Revalidate each Browse hit against current state, date key and exact facet. Reject incomplete change ranges before inferring removals. Metadata refresh must not download all originals. Keep byte verification explicit and mandatory for migration.
* Journal intended revisions before sending writes. An immutable matching CHANGE proves a lost acknowledgement even if another edit intervened. Batch replay must return the original receipt without overwriting the later edit. Account for up to 55 writer actions before receipts. Check size and item limits before committing.

UNSET is migration-only. Omit hasUnset from the v2 contract and ignore it in historical fixtures. The gallery has no UNSET badge, filter or marker detection. Preserve filenames and titles as supplied.

### Producer decisions

Keep source identities and approval local. Filter by original capture day and sort by UTC instant. Use host HEIC decoding and optional locally installed FFmpeg for video posters. See the [proposal handover](../openspec/changes/add-self-hosted-gallery/photo-copy-handover.md).

## Catalog and browsing

Keep direct lookup by immutable asset ID and the migration manager's revision contract. Move ordering and exact filters into sparse Browse index entries. Keep browser-only indexes for arbitrary combinations. This avoids both a cold full-library download before first paint and a combinatorial set of GSIs.

| User action | Execution |
|---|---|
| Open, reverse or bound timeline | Query Browse by library and active or Trash partition, with UTC sort-key bounds and ID tie break. Fetch base rows in batches, restore order and validate stale hits. |
| Filter by category or tag | Query the matching dated facet partition. Category retains case. Tags use trimmed lowercase values. |
| Open editor or compare revisions | Strongly consistent GetItem by library and MEDIA#id. |
| Search substrings, combine filters, sort by multiple fields, group duplicates or filter albums | Worker over synchronized IndexedDB records. Build lookup maps for album, payload, sources, kind, tag and category. Run text matching off the UI thread. |
| Jump to a numbered position, show exact totals or bound picker years | Use the worker's ordered matching ID vector. DynamoDB cursors alone cannot provide arbitrary offsets. |
| Refresh another device's changes | Strongly query ordered CHANGE entries after the last applied sequence and batch-read current assets. |

The Browse GSI is [eventually consistent](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/GSI.html). Overlay committed changes until reconciled. Use a fixed-width timestamp, consistent time zone and deterministic tie ordering. Reverse traversal reverses ID ties too. For strict compatibility use ascending ID ties in the completed local view and retain the visible anchor when order changes. Test large equal-timestamp groups. No table Scan or per-card API calls on the grid path.

**Cold start.** GET /v2/media accepts bounded limit, direction, one indexed filter, date interval and opaque cursor tied to the catalog, generation and normalized query. Cap page size by response bytes as well as count. Resume from the last consumed key. Retry unprocessed batch keys. Render the first visible rows immediately. In parallel read the CONTROL watermark, then page strong primary-key queries for MEDIA records through /v2/snapshot. Stream compact compressed records including searchable fields, excluding blobs and signed URLs. Resume interrupted snapshots in a staging namespace. Replay changes after the starting watermark through a fresh watermark before exposing complete counts. Indicate indexing progress and cancellation. Mark incomplete searches as partial. Never report a definitive empty result from a partial cache.

**Warm start.** Check authorization and catalog identity, restore cached rows, then reconcile /v2/changes on focus, after writes and periodically while visible. Commit updated rows and cursor in one IndexedDB transaction. Ignore older per-item sequences and deduplicate retries. Rebuild on generation change or a log gap. Handle quota failure with bounded in-memory browsing, explicit degraded search and retry. Separate connector, catalog and generation namespaces, including in-flight requests. Ignore late responses after switching. Do not promise offline writes.

**Scale tradeoff.** At 1 KiB of assumed summary data per asset, 50,000 records are about 49 MiB before compression and browser overhead. Measure real descriptions, memory, storage and time to complete arbitrary search on mobile. Each extra facet adds write cost. The CONTROL counter serializes writers. Benchmark this against import speed before committing the schema. If unacceptable evaluate partitioned counters and independent cursors. Exact album and duplicate queries on first load are candidates for dedicated index entries if cold search is too slow.

## Preview and media delivery

POST /v2/media-urls accepts a bounded batch of IDs and variants. Resolve canonical keys server-side. Return per-item short-lived signed GET URLs with expiry. Fetch directly from S3. Treat [signed URLs as bearer credentials](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html). Refresh on demand for expired playback or seeks. Never send the gallery bearer header to S3.

* Use 320 WebP for small cards and 1280 for large previews, then original on demand. Video posters avoid hundreds of video downloads. Support ranged playback, fullscreen and explicit original download. Offer fallback for unsupported video codecs and HEIC. Never automatically substitute a grid of originals.
* Store thumbnail blobs in IndexedDB keyed by connector, catalog generation, media ID, recipe, checksum and size. Keep rotation as a display transform. Check cache before requesting signatures. Deduplicate concurrent fetches, revoke unused blob URLs, virtualize large grids and prioritize visible cards over one viewport of directional prefetch. Cancel obsolete requests on navigation. Reduce prefetch on constrained links.
* Start with a configurable shared least-recently-used budget of the smaller of 256 MiB or 10% of estimated origin quota. Prefer small previews, protect catalog space, evict on quota errors and expose usage and clear controls. A 50,000-item library at 50 KiB each would need about 2.4 GiB for one size alone. Cache only viewed and nearby items. No persistent original cache by default.

## Manager behavior and writes

The [branch review](photo-copy-branch-review.md) is the regression checklist. Follow the final local manager interaction model, including keyboard behavior, modal dismissal, pagination and all existing edits. Import, raw file repair and provisioning remain in photo-copy.

PATCH /v2/media/{id} requires If-Match and an operation ID. Validate a field allowlist. Accept title, description, date, category, tags, rotation and agreed review fields. Never let clients modify object identity, dimensions, hashes, provenance or keys. Validate byte limits, not JavaScript string lengths. Generate a fresh opaque revision. Store an operation receipt with the request digest and resulting revision in the same transaction for retry safety. Reject reuse with different input. Return the committed record. On a stale revision show local and current values, offer reload or explicitly reapply against the new revision, and detect a second race. Avoid blind overwrite. Undo and redo are new conditional edits. Preserve the local draft after network failures.

**Independent Trash.** Gallery Trash and Restore set cloudTrashed to true or false. This affects the gallery across devices only. Keep bytes, metadata and the migration workspace’s Trash and approval untouched. The importer preserves cloudTrashed on every rewrite and never derives it from local Trash.

**Idempotent batches.** Validate up to 640 unique targets and expected revisions before dispatch. Persist the immutable manifest and random batch ID before the first POST /v2/batches. Bind that ID to the catalog, generation and canonical manifest digest. Send bounded chunks with stable item IDs derived from batch ID and asset ID. Use explicit target values even for rotation and Trash. Store a conditional per-item receipt with the payload digest, expected revision and result in the same transaction as the mutation, index and change log. Check receipts before stale revision checks, including after a concurrent duplicate loses the transaction. Return the recorded outcome for identical replays, reject changed input and never reapply a committed edit. Keep receipts for the generation and reject old generations.

Expose progress and per-item outcomes. On reconnect or a lost response, resume only unresolved items with the original IDs. Rebase conflicts as new explicit operations. Undo only confirmed successes in one history entry using a fresh idempotent batch. Respect [DynamoDB transaction limits](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html) per asset. Test duplicate and reordered chunks, a lost response after commit, concurrent tabs, restart after partial completion and undo replay. Each successful item advances its revision and change sequence exactly once.

## Revised delivery sequence and gates

1. Exchange fixtures with the photo-copy agent. Freeze v2 only after both writers reproduce keys and revisions.
2. Benchmark a synthetic 50,000-item library including skewed timestamps, 50 tags, large descriptions, duplicates and multiple albums. Test interrupted conversion, conditional races, index lag, counter contention, write cost and rollback. Complete thumbnail production in photo-copy before the owner's bulk migration.
3. Build the self-hosted PWA, independent API stack and optional public site. Test release checks, connector isolation, revoked credentials, CORS, denied paths, cross-account libraries and resource retention on stack removal.
4. Deliver timeline, thumbnail cache, background sync and complete local searching. Measure first cards, warm navigation, bytes, eviction and offline recovery. Proposed targets on a 5 Mbps, 150 ms RTT link are first visible small previews within 3 seconds and warm cached page changes within 200 ms at p95 on a reference laptop. Record mobile results separately. These are targets, not measurements.
5. Deliver editor, rotation, Trash, bulk actions, undo, conflict reconciliation, duplicate review and all applicable branch regressions. Verify with two browsers and photo-copy editing the same item. Test slow video seeking, keyboard and touch.
6. Pilot the author’s library through the standard connector. Verify DNS, release provenance, backup, rollback and public-site risk disclosure before publishing.
