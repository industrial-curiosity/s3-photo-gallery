# A bring-your-own photo gallery

Design targets · 18 December 2026 · See the [implementation and verification status](gallery-rehearsal.md).

## Product boundary

One static application can manage several independent libraries on a device. Each owner runs the data plane in their own AWS account. The publisher runs only the optional static distribution at photos.industrialcuriosity.com. No gallery accounts, registration, connector database, telemetry, central proxy, cross-account roles or publisher backups. Use the identical deployment and connector flow for the author's first 50,000 items. Favorites, link sharing and private collections are future work. A connector secret conveys full control and must never serve as a share link.

    Publisher or owner static origin ── application files ──► browser
    Browser ── owner credential ──► owner API Gateway ──► Lambda ──► owner DynamoDB
    Browser ◄── short-lived signed GET ── owner Lambda
    Browser ── direct media GET / Range ──► owner private S3
    Browser ── signed part PUT on enabled libraries ──► owner private S3
    Owner's local photo-copy ── verified originals, derivatives and catalog ──► same storage

### The trust decision

The static host normally receives asset requests, including network metadata such as the visitor's IP. It gets no application data by design. However, whoever can replace hosted JavaScript can read any credential available to that code, query the API and read the responses. This includes locally encrypted keys once unlocked. CORS, a service worker and integrity hashes delivered by that same host cannot remove that power.

**Fully self-hosting the PWA, API and storage is the recommended use of this repository.** Serve a reviewed, pinned release from an owner-controlled origin. Publish reproducible artifacts and checksums. Review releases before promoting them to that origin. Self-hosted clients check only their own site for updates and never contact the publisher.

Anyone willing to trust the publisher can instead deploy the API alone and use https://photos.industrialcuriosity.com. Require explicit public-origin configuration in the API and bucket. Before accepting a connector key on that site, explain that current and future hosted code can access credentials, cached data and connected libraries. Offer the self-hosting guide and record acknowledgement once in localStorage. Installing the public PWA retains that trust relationship.

## Deployment and connection

1. Reuse a private photo-copy v2 library or [create standalone storage](operations.md#phone-backup). The [shared contract and agent handover](photo-copy-handover.md) defines the exact keys, attributes, concurrency conditions, thumbnails, conversion and fixtures. Agree it before migrating at scale.
2. This repository exposes independent API and static website stacks. Support API alone, API plus owner site, and website alone for the public distribution. Accept existing region, bucket, table, prefix, library and exact allowed website origins as deployment inputs. Resolve certificate and DNS only for a website. Verify hosted zone control and certificate coverage before releasing the public domain. Removing stacks must leave imported resources intact.
3. Default to one API deployment per library, including several in the same account. Bind the Lambda role to one prefix pair, table, index and library. Permit reads of originals and thumbnails, catalog reads and conditional metadata/index writes. Enable conditional original and preview creation only for upload deployments. Permanent Trash cleanup owns version deletion. Keep AWS credentials out of the browser and derive resource names on the API. Constrain facet deletion to internal validated operations. Distinct library names or distinct tables are required to avoid collisions.
4. Generate an owner-held random 256-bit connector secret locally. Install only a verifier digest in the owner deployment. Never put the raw key in stack outputs, templates, CLI arguments, logs or URLs. Display the endpoint as a stack output. Allow two key IDs during rotation, revoke separately and default to no authorizer caching. Use an API Gateway HTTP API with Lambda authorizer checking the bearer secret in constant time on every protected route. Apply throttles and redact request bodies, headers, signed URLs and media metadata. Reject redirects for authenticated calls. [AWS advises against using usage-plan API keys as authorization](https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-api-usage-plans.html).
5. Allow unauthenticated preflight only for configured origins, methods and headers including Authorization and If-Match. Configure S3 GET/HEAD CORS for the same origins, Range and required response headers for video and browser caching. Have the owner review a merged CORS configuration for existing buckets. Preserve other rules. CORS is a browser control, never the permission check.
6. Add a connector with label, HTTPS endpoint and key. Authenticate GET /v2/library to read catalogId, generation, schema, capabilities and sequence. Verify a real preview when possible. Distinguish empty catalog, invalid secret, incompatible schema, offline, denied S3, missing derivative and CORS configuration. Never send a saved key to an edited endpoint. Require fresh pairing if identity changes.
7. Keep an array in localStorage with random connector IDs, endpoint, label, pinned catalog identity and optionally a remembered key. Use the last successful connection as a default. Store the selected connector ID and open state separately in sessionStorage per tab. After trust confirmation, resume an open connector only with a matching session key and endpoint. Recheck the pinned identity online. Require an online identity check for every open. Suspend browsing offline and recheck the pin before resuming. Preserve drafts while paused. Lock keeps the choice closed, and Forget invalidates the choice and key across tabs. Keep keys in sessionStorage by default and clear them on Lock. For remembered access use passphrase-derived encryption with random salt and authenticated encryption with fresh nonce per save. Never save the unlock secret. [OWASP describes the localStorage exposure](https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html). Treat cached photos and metadata as sensitive device data too. Require explicit risk acknowledgement for unencrypted key storage. Keep metadata and preview caching independent of connector storage.
8. Bundle dependencies locally. Disallow third-party scripts, frames, analytics and remote fonts. Render all catalog values as text. Restrict network destinations to owner origins where known. Public builds accepting arbitrary endpoints have weaker network restrictions. Suppress referrers. Clear secrets, history and outstanding reads on lock. Forget removes all connector storage across tabs. Warn that device removal does not revoke a copied key or already signed URL.

## Phone backup

The [upload strategy](../openspec/strategies/gallery-uploads.md) uses direct S3 multipart transfers. An authenticated library advertises `phone-backup` and `thumbnail-settings` together when enabled. The owner API coordinates the [v2 writer protocol](gallery-v2.md#phone-publication). The site publisher can read selected files, local upload history and credentials and can cause billable activity.

**Choose files** starts local hashing and a library check. **Back up files** uploads the checked missing files. Each file stays in one list through completion. **View in gallery** looks up the exact active record and opens it in the viewer independently of filters and sort order. Merging that record leaves the sync checkpoint unchanged. Previous attempts are local and never count toward cleanup.

The PWA hashes only selections. It tracks each local occurrence separately and transfers identical content once. Browser storage holds progress and names under the connector, endpoint, catalog and generation. The current tab runs at most two active files with one part each. Close, Lock or a library change suspends work. Forget removes local recovery data. Reconnect and reselect the same content to continue. A matching digest alone cannot establish that a picker supplied every component of an original. **Free up space** checks access online before manual comparison. Automatic discovery, background backup and device deletion belong to future native app exploration.

### Backup date selection

Desktop and mobile use the same bounded file reader before transfer. Prefer original capture metadata with an offset, then an original local clock reading without a known offset. Keep all available precision up to nine fractional digits. Fall back to other embedded times such as EXIF digitization or general date and movie header creation time, then a complete camera filename date and time, then picker modification time. Treat a zero modification timestamp as unavailable. If nothing qualifies, request manual entry on that row. Preview decoding is independent.

Preserve the selected timestamp across resume, even if a new selection has a different name or modification time. Show the current catalog value for existing matches. The [storage contract](gallery-v2.md#backup-timestamps) keeps offset uncertainty and the source separate from the date used for sorting.

## Installable PWA and release lifecycle

Follow sudoku/static-website/sw.js, js/update-checks.mjs and its build-version-display and periodic-service-worker-update-checks specs with these gallery rules.

* Stamp the page header and worker cache name (gallery-shell-<build>) from one UTC YYMMDD.HHmm build value. Prevent two different published builds sharing a timestamp. Include a standalone manifest, versioned icon filenames, styles, scripts, workers and offline entry page in an explicit same-origin precache list. Install only a complete build. Keep the previous build usable on failure. Publish the stable entry files after the immutable assets.
* Fetch the latest entry on online navigation. Each entry points to a single versioned set of scripts, styles, workers, icons and manifest. The service worker can show Offline from the installed build for clean entries and recognized view queries. Refresh and unknown queries bypass the shell. Never intercept authenticated requests, signed URLs or media in the shell cache.
* Register the same-origin `/sw.js` on launch with HTTP caching disabled for worker updates. Publish it alongside the entry after uploading all immutable assets. Keep the current and preceding published assets and workers using [deployment-time cleanup](operations.md#costs-and-rollback).
* Register on launch. Visible online tabs check eligibility every 30 seconds. Reserve a periodic check in IndexedDB once every six hours across tabs, including failed attempts. On return or reconnection, retry after a shared 30-second cooldown. Library sync has its own schedule.
* After successful precaching, the worker takes control. Each tab compares its build with the controller via GET_BUILD_VERSION and verifies a different tag against release.json before reloading. This prevents an older controller from reloading a newer network entry. A visible online tab reloads automatically when safe. Show a pending notice during drafts, saves and interrupted batches. Preserve connector settings, update timestamps, pending operation IDs, catalogs and thumbnails through upgrades. Keep schema migrations separately versioned.
* Verify concurrent background checks, the six-hour boundary, interrupted installation, online reloads, offline shell reopening and activation of matching and different builds.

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

Keep source identities and approval local. Filter by original capture day and sort by UTC instant. Use host HEIC decoding and optional locally installed FFmpeg for video posters. See the [proposal handover](../openspec/changes/archive/2026-12-19-add-self-hosted-gallery/photo-copy-handover.md).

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

For connectors advertising `download-original`, an explicit download sends `variant` set to `download`, one ID in `ids`, and both `catalogId` and `generation` to the same authenticated route. Reject extra fields and validate the binding and catalog row before signing the original key. Only this variant sets `ResponseContentDisposition`. The attachment supplies a quoted ASCII fallback and a percent-encoded UTF-8 `filename*`. Limit the name to 200 UTF-8 bytes including the saved civil day and final extension. Replace controls, directional overrides and reserved characters, guard device names and use the ID for an empty stem.

Each activation gets a new 900-second signature in a no-store response. The client discards disconnected responses and hands HTTPS links to the browser in an isolated context without a referrer. It keeps download links out of preview caches, storage and logs. The existing owner role and media prefixes suffice. See [download and rollout instructions](operations.md#download-an-original).

* Use 320 WebP for grid cards. The editor and fullscreen load originals independently of 1280 rendition availability. Support ranged playback and a separate Open original action for unsupported formats. Never automatically substitute a grid of originals.
* Store thumbnail blobs in IndexedDB keyed by connector, catalog generation, media ID, recipe, checksum and size. Keep rotation as a display transform. Check cache before requesting signatures. Deduplicate concurrent fetches, revoke unused blob URLs, virtualize large grids and prioritize visible cards over one viewport of directional prefetch. Cancel obsolete requests on navigation. Reduce prefetch on constrained links.
* Store original photos only after explicit opt-in for the connector, catalog and generation. Verify the whole-file ID and size for opened photos up to 10 MiB. Reuse verified blobs for 24 hours from insertion. A revision check in the write transaction prevents a late download from undoing opt-out. Keep videos and explicit original links outside this cache.
* Share the smaller of 256 MiB and 10% of estimated origin quota across media. Sweep expired originals first, then evict least recently used originals before previews. Browser eviction can remove data earlier.

## Manager behavior and writes

The [branch review](photo-copy-branch-review.md) is the regression checklist. Follow the final local manager interaction model, including keyboard behavior, modal dismissal, pagination and all existing edits. Bulk migration and raw file repair remain in photo-copy. The gallery can ingest explicitly selected files and provision an empty v2 library.

The manager serializes committed view state into the query string. Tab storage supplies bare launches and library-specific restoration. History state binds entries to the active library and retains scroll. Coalesce typing and replace automatic bounds corrections. Search album labels locally and commit only the selected key or clear action. Sort by descending capture instant by default. Use the same measured columns for Auto and rendering. Medium targets 140–186 CSS pixel minimum widths with a 210 pixel cap. Show the displayed one-based range independently of the numeric jump and slider.

The single-item editor keeps zoom and the intended center in memory for the open photo or video. At 1× both views center the entire rotated original and preserve its aspect ratio. Wheel zoom scales the loaded picture around the pointer up to 10× that fit. The frame clips overflow and keeps any axis that fits centered. Keeping the center as a fraction of each dimension lets the viewer restore it after a temporary size constraint. Only the picture moves, so controls stay anchored and inspection requires no extra download.

At any zoom, an unmodified primary mouse click on the video picture toggles playback once. The pointer must return to the same picture on release within 300 ms and stay within 5 CSS pixels of the press throughout the gesture. Both limits are inclusive. Moving farther starts a drag even if the pointer comes back or reaches a pan limit. Only a magnified picture can pan. A hold can become a drag. Canceling the gesture, changing the view or renewing the source invalidates the pending click. Controls, overlays, margins and touch gestures keep their own behavior.

See [Review and edit media](operations.md#review-and-edit-media) for current controls and mixed-label behavior. The media type selector uses the existing per-library kind filter. Thumbnail cards put fullscreen above the action menu on the right. The editor places the menu beside fullscreen. The shell supplies the sound preference to the manager. Settings stores a boolean under `gallery.autoplaySound` in local storage for the origin. Missing or invalid values enable sound. Failed writes leave a tab override. The same menu calls the existing guarded Lock action with the active library name. About uses the packaged logo and release stamp. Only activating Donate contacts the external site.

Both entry paths mount one inline video and apply the sound preference once per new item. At 1× the browser supplies native controls. Above 1× the editor attaches an upright playback bar alongside the transformed video. The bar follows player events and hides during idle playback unless focused or in use. Returning to fit restores native controls. Switching modes retains the element. The editor suspends inspection during signed URL renewal and restores the intended view on fresh metadata. The media loader restores position, sound and playback intent. Final failure removes inspection controls. Denial leaves manual Play available. Closing detaches the source. Autoplay of originals can increase transfer costs. For visible videos, preload metadata through the existing signed original URL with up to three concurrent reads. Release media on completion, timeout or departure from the grid. Reuse known lengths in memory for the open library. The browser controls the number of bytes transferred. Rotation preserves the draft. Trash and Restore resolve the draft first and apply the requested state against the latest saved revision, skipping a move already made by another writer. The worker combines manual links with visible payload matches before pagination. Versioned links live under the connector, catalog and generation in browser storage when caching is enabled. Cloud edits never include them. The bulk editor computes absolute targets per item and omits unchanged fields and rows before batching. Individual editor changes keep PATCH.

PATCH /v2/media/{id} requires an expected revision and an operation ID in the request body. Validate a field allowlist. Accept title, description, date, category, tags, rotation and agreed review fields. Never let clients modify object identity, dimensions, hashes, provenance or keys. Validate byte limits, not JavaScript string lengths. Generate a fresh opaque revision. Store an operation receipt with the request digest and resulting revision in the same transaction for retry safety. Reject reuse with different input. Return the committed record. On a stale revision show local and current values, offer reload or explicitly reapply against the new revision, and detect a second race. Avoid blind overwrite. Undo and redo are new conditional edits. Preserve the local draft after network failures.

**Independent Trash.** Gallery Trash and Restore set cloudTrashed to true or false. This affects the gallery across devices only. Keep bytes, metadata and the migration workspace’s Trash and approval untouched. The importer preserves cloudTrashed on every rewrite and never derives it from local Trash.

**Idempotent batches.** Validate up to 640 unique targets and expected revisions before dispatch. Persist the immutable manifest and random batch ID before the first POST /v2/batches. Bind that ID to the catalog, generation and canonical manifest digest. Send bounded chunks with stable per-item operation IDs. Use explicit target values even for rotation and Trash. Store a conditional per-item receipt with the payload digest, expected revision and result in the same transaction as the mutation, index and change log. Check receipts before stale revision checks, including after a concurrent duplicate loses the transaction. Return the recorded outcome for identical replays, reject changed input and never reapply a committed edit. Keep receipts for the generation and reject old generations.

Expose progress and per-item outcomes. On reconnect or a lost response, resume only unresolved items with the original IDs. Rebase conflicts as new explicit operations. Undo only confirmed successes in one history entry using a fresh idempotent batch. Respect [DynamoDB transaction limits](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html) per asset. Test duplicate and reordered chunks, a lost response after commit, concurrent tabs, restart after partial completion and undo replay. Each successful item advances its revision and change sequence exactly once.

### Review and delivery

The manager pairs the last accepted worker order with its records and reconciles visible cards by ID. Preview reuse requires matching 320-pixel status, recipe and hash. Failed previews retry on a later redraw. Leaving the page releases URLs and duration probes. Routine recovery blocks writes while allowing paging. A pressed pager button holds incoming results until activation or cancellation.

The session stores a requested start per library. The manager clamps a separate displayed start against the latest worker result for the grid, selection anchors and both persistent pagers. An explicit move or completed result saves the effective start. An automatic partial redraw preserves the request and scroll position where possible. The two toolbar calendars keep tentative focus local to the dialog. Only a chosen day, valid typed edit or clear changes the inclusive day filters. The editor retains its separate offset timestamp.

Horizontal arrows use the pager or guarded item navigation. Fullscreen Space updates the same selection as the card. Individual grid selections establish a transient ID for inclusive Shift ranges. Resolve it against the displayed order at each gesture and apply the entire range through the existing manual limit and frozen membership checks. Store frozen order, exclusions, token and starting position separately from tab scroll state. Reconcile after indexing by connector, catalog and generation. New arrivals stay outside the snapshot. See [review controls](operations.md#review-and-edit-media).

Partition changed rows into manifests of at most 640 operations and 1 MiB each, including the envelope. Drain legacy batches first. The local IndexedDB store admits one versioned action per binding, stores immutable parts and checkpoints each ten-result response with the next cursor. Compare action and cursor in the same transaction. Receipts protect repeated requests. Only the originating selection consumes the completion summary. Uncached delivery uses memory. Each history direction retains up to 50 entries and 2,560 snapshots, evicting whole entries. Larger selections than 1,280 clear both stacks on first success.

### Storage summary

The authenticated library advertises `storage-usage`. GET reads the last complete result. POST requires the catalog ID and generation and advances at most ten pages in 20 seconds. The owner derives both listing prefixes. The existing library partition stores a non-indexed `STORAGE#v1#` row suffixed by the SHA-256 digest of the JSON array of bucket, root, catalog ID and generation. Conditional versions and a 35-second lease guard checkpoints and publication after a ready CONTROL check. Counts and bytes are decimal strings. Neither the catalog sequence nor media rows change.

Only visible, connected viewers advance a due pass. They cache completed measurements by connector and generation when enabled. Estimates compare complete sync states after the measured sequence and reset on gaps. See [timing, costs and rollout](operations.md#library-storage).

## Revised delivery sequence and gates

1. Exchange fixtures with the photo-copy agent. Freeze v2 only after both writers reproduce keys and revisions.
2. Benchmark a synthetic 50,000-item library including skewed timestamps, 50 tags, large descriptions, duplicates and multiple albums. Test interrupted conversion, conditional races, index lag, counter contention, write cost and rollback. Complete thumbnail production in photo-copy before the owner's bulk migration.
3. Build the self-hosted PWA, independent API stack and optional public site. Test release checks, connector isolation, revoked credentials, CORS, denied paths, cross-account libraries and resource retention on stack removal.
4. Deliver timeline, thumbnail cache, background sync and complete local searching. Measure first cards, warm navigation, bytes, eviction and offline recovery. Proposed targets on a 5 Mbps, 150 ms RTT link are first visible small previews within 3 seconds and warm cached page changes within 200 ms at p95 on a reference laptop. Record mobile results separately. These are targets, not measurements.
5. Deliver editor, rotation, Trash, bulk actions, undo, conflict reconciliation, duplicate review and all applicable branch regressions. Verify with two browsers and photo-copy editing the same item. Test slow video seeking, keyboard and touch.
6. Pilot the author’s library through the standard connector. Verify DNS, release provenance, backup, rollback and public-site risk disclosure before publishing.

## Permanent deletion from Trash

Deploy the updated site to readers and refresh old tabs before using the updated API. Review the owner stack diff and obtain approval before deployment. Every accepted library connector gains permanent deletion with the API update. Reopen the library to refresh capabilities. A site-only update cannot grant storage permissions. An older API omits the capability, so the gallery keeps reversible Trash and Restore available.

The existing Lambda authorizer verifies the normal connector on every route. The gallery checks the pinned ready v2 catalog and atomically claims an absent asset lock with the exact trashed revision. No producer flag or separate key permission is consulted. Stop older writers during purge and recovery until they follow the [shared lock protocol](photo-copy-handover.md#permanent-deletion).

The existing Gallery role gains version listing limited to the library media and thumbnail prefixes and version deletion for originals and the two preview sizes. The handler derives and checks exact keys. No new worker, bucket or queue runs. Hosted users must accept the revised warning before connecting because code served by the publisher can exercise the same deletion authority.

The client journals confirmed targets in IndexedDB even if media caching is off. It submits up to 640 revisions or 1 MiB per POST to `/v2/purges`. GET lists pending IDs, GET by ID pages outcomes and POST to the ID's `/continue` advances bounded work. Another authorized device can resume submitted manifests. Clearing browser data can lose unsent selections. One claim removes the catalog entry permanently. Cleanup enumerates exact versions and markers of the original and both previews, removes older versions before the current entry and verifies absence. A 20-second request budget and 25-second attempt lease bound retries. Losing a lease never releases the asset lock.

S3 listings, Lambda requests and duration, catalog operations and retained receipts incur costs. A fully populated 50,000-item library can require 300,000 version listings for first checks and verification alone. Current-object measurements exclude retained versions. The confirmation estimates current bytes, not a bill reduction. Existing signed links may work until deletion or expiry. Backups and copies outside the library are unaffected.

Keep a connected gallery open for progress. After a permissions, retention or MFA failure, resolve the bucket restriction with the owner and use Retry cleanup. Do not bypass retention or remove a lock manually. For planned rollback stop submissions, drain pending work and deploy a compatible API without the purge routes and grants after approval. For emergency revocation remove the compromised verifier and deploy with approval. Recover pending work using a valid replacement connector. Keep removal-aware readers and history. Rolling back cannot restore deleted files.

### Shared media isolation

The page links to the stable `/app.webmanifest` so Android can check for changes
across releases. The worker falls back to its versioned manifest and icon offline.

The worker intercepts same-origin /share-media POST navigations before its GET
cache filter. Multipart file parts stay in worker memory for up to 60 seconds.
Each batch receives a random, single-use fragment token and a 303 root redirect;
only the receiving root window can claim it through a MessageChannel. The window
removes the fragment before restoring connections. Expiration, replay or worker
replacement requests another share instead of replaying a POST. Unassigned bytes
are never stored in IndexedDB or caches or forwarded by the handler.

The worker rejects cross-origin web submissions. The receiving window uses
the only saved library or shows one button per destination. After setup or
unlock and tab ownership, Phone backup checks the entire batch and queues
eligible missing files once per content ID. In-app pickers require submission. Unassigned review defers automatic updates; dismissal releases its files.
Preview reasons are allowlisted local metadata per missing slot in the existing
connector/catalog/generation queue; current original verification takes priority.
