# Gallery architecture and rollout

## Context

The CDK entry point supports website, API and combined deployments. The [gallery design](../../../../docs/gallery-design.md) and [manager regression matrix](../../../../docs/photo-copy-branch-review.md) supply detailed interaction cases. This change supersedes unresolved choices there. The authoritative interoperability baseline is **photo-copy 5d858cc**, docs/gallery-v2.md and docs/gallery-v2.json. The gallery snapshots match that revision. The earlier bfbd53d fixtures contained hasUnset. A deep comparison confirmed its removal is the only fixture change across four rows. Ignore that historical field. The [disposable rehearsal](../../../../docs/gallery-rehearsal.md) additionally exercised two v2 writers on one synthetic original.

## Goals / Non-Goals

Serve a 50,000-item library from owner infrastructure with fast repeat browsing, safe editing and independent connectors. The publisher has no AWS principal, user records or central API. The public site is an optional trusted code supplier. Imports, local review, original transformations, social features and sharing are outside this change.

## Decisions

### Installation and trust

Split the CDK entry into independently selectable API and site deployments. Each API takes one owner region, existing bucket, prefix, table, library, catalog identity, generation and exact origin allowlist. Use separate roles per library, including the author's own. The website uses a private static bucket behind CloudFront. Support the distribution hostname or owner DNS and a matching us-east-1 certificate. Only publisher site configuration targets photos.industrialcuriosity.com. Deploy the site first to establish the origin if necessary. Merge S3 GET and HEAD CORS including Range into existing rules without replacing unrelated consumers. Allow exact API preflight headers and methods. Uninstall retains imported storage.

Generate a random 256-bit secret locally, pass only a verifier digest and key ID to the HTTP API Lambda authorizer, compare in constant time and disable decision caching. Allow overlapping IDs for rotation. Rate limit requests. Never log credentials, media details or signed URLs. Scope Lambda to one table partition, corresponding Browse partitions and read-only media and derivative paths. Reject malformed IDs, injected keys, redirected credential requests and cross-library cursors. No callbacks or central event fan-out are required.

On first use select an HTTPS endpoint and enter its key. GET /v2/library authenticates, checks schema and pins identity, generation and capabilities. Show empty, inaccessible and incompatible libraries distinctly. Fetch a first page and sign visible previews only. Store local connector labels and pinned endpoints in localStorage. Default to session secrets with opt-in passphrase encryption using salted derivation and authenticated encryption. Cancel pending requests on switch and reject late responses. Purge all tabs on forget. Public code can read unlocked secrets. Require explicit acceptance before entry and explicit owner CORS opt-in. Self-hosted builds bundle every dependency and contact only owner origins.

Discovery consumes the producer export and region locally, writes the verifier and private key separately and refuses existing destinations. The API deployment wrapper checks the expected bucket owner, asks before modifying shared CORS, rereads to detect races and verifies the result. Failure leaves the deployed stack available for a retry. The operator owns changes to unrelated rules and cleanup after removal.

Session keys survive reload in the same tab. Lock clears session keys. Bind remembered encrypted credentials to the saved endpoint and continue reading older sealed data. Remembering plaintext requires explicit acceptance and remains effective after Lock. Offline reopening uses cached metadata and an encrypted connection.

Keep the selected connector ID and whether the gallery was open in sessionStorage alongside the existing tab keys. Update the choice when selecting a saved library or accepting a switch. Mark it open only after a successful connection. A canceled switch leaves both values intact. Lock clears automatic reopening and the tab keys while retaining the choice. Forget removes the matching choice in every tab. Choosing Add a library cancels automatic reopening.

After the publisher trust check, resolve the tab choice against saved connectors by ID. A valid open session uses the normal connection path, including endpoint matching, online identity and generation validation, and the existing encrypted offline cache rules. Restore the library view only after these checks. A missing or invalid choice can fall back to the setup screen. Shared connector order can suggest a default there but cannot authorize an automatic connection. On failure stop automatic retries and offer the usual unlock or reconnect controls.

### Shared storage and reads

Use the [handover key layout](../../../../docs/photo-copy-handover.md) with the following decisions. Keep source names, approval, paths, migration Trash and review markers local. One whole-file SHA-256 identifies an asset. Union verified album memberships, preserve absent contributions and never infer removals from a workspace. Retain the smallest copy number per album, with decimal strings for uint64 values. Keep unknown provenance distinct from empty. Group duplicates by known media-payload-v1 hash across distinct IDs.

GET /v2/media uses the sparse Browse index for timeline, category or tag. Bind cursors to the normalized query, generation and full continuation key. Validate membership, facet and sort key after strongly reading base rows in batches. Use fixed nine-digit UTC timestamp keys and stable ID ties. Apply inclusive date bounds to the original timestamp's civil day. Widen UTC query bounds by a day on either side, post-filter exact civil days and continue until the page fills or ends. Exclude unknown dates from bounded queries and picker years. Preserve original offsets and fractions. Manual edits retain the chosen offset and set dateOrigin to manual. Protect unknown legacy dates from automated replacement.

GET /v2/snapshot pages strongly consistent MEDIA records after a CONTROL watermark. GET /v2/changes returns ordered sequence pages. Replay through a new watermark before publishing the staged worker index. Commit each cursor with its rows in IndexedDB. Reconcile on focus, after writes and while visible independently of release checks. Reject gaps, regressions and wrong-generation data. Never download originals for routine metadata sync. During initialization allow indexed browsing and label partial results. Use local ordered ID vectors for exact jumps, arbitrary sort combinations, albums, duplicates and substring search.

### Browsing and local review

Auto fits full rows within the thumbnail limits of 40, 160 or 640. Fixed counts of 20, 50 and 100 retain the first visible item when resizing. Store the choice with the per-tab library view. Missing label filters use a distinct null selection so ordinary labels remain searchable.

Following photo-copy fbde7a7 and ae3b52e, store symmetric manual links outside cloud metadata. Save versioned peer sets under the connector, catalog and generation in IndexedDB when caching is enabled. Reject stale writes, refresh other tabs and clear on forget. Otherwise keep the links in memory. After filtering, join visible peers and known payload groups using a stable representative. Remove singletons before paging. Keep automatic hashes intact through unlink, undo and redo.

### Editing and retries

GET and PATCH /v2/media/{id} use strong reads and expected revisions. Merge disjoint edits against a common base. Preserve extensions losslessly and reject mismatched mirrored revisions. Each mutation updates CONTROL conditionally on identity, ready state, generation and sequence, writes MEDIA with fresh revision, updates fixed category and tag slots, persists category suggestions and inserts CHANGE and receipt atomically. Normalize as Go does, including 50 input tags before deduplication, 80 bytes each, 100-byte category, 1024-byte title and 16384-byte description. Keep cloudTrashed independent. Maintain visibility in all facets.

POST /v2/batches binds an immutable manifest digest to a catalog-scoped ID. Preflight all selected revisions, persist operation IDs before sending bounded chunks and use absolute target values. Check durable receipts before revision validation on retries. Return the recorded result on identical replay and reject changed payloads. Reread after races and retry counter contention with jitter. Retain receipts for the generation. Resume unresolved items after interruption. Report partial success and group successful edits into one tab-local conditional undo. Use new IDs for undo and redo, invalidate other tabs and cap history at 50 changes or 1280 snapshots per direction. Allow typed navigation through the final full page.

The bulk form initializes from the shared category and tag intersection. A blank mixed category preserves each original. Following photo-copy 1354464, the first click promotes a partial tag to all items and the second explicitly removes it. Re-adding it clears the removal. Keep the removal set separate from text edits. Restore selected IDs against the complete filtered result in the same tab and library. Deselect completed items from the submitted selection, including unchanged rows. Preserve failures for retry and keep ordinary single-item edits independent of selection. For each item combine entered tags with its untouched partial tags. Validate all results before constructing the existing absolute edits. Skip unchanged fields and items so category-only edits preserve tags, partial-only removals count as drafts and undo restores distinct starting values.

### PWA and previews

Use Sudoku’s network-first reload and stable /sw.js registration. Publish the entry and worker after immutable versioned assets, retaining the manifest and versioned workers for older clients. Install a complete offline build before activation. Check on launch and reserve background attempts every six hours across tabs. Activate matching builds silently and offer refresh for changed builds when edits and saves are complete.

POST /v2/media-urls resolves bounded ID and variant lists server-side. Serve private thumbnails from thumbnails/v1/<id> under the library prefix, with intrinsic orientation applied once and user rotation applied in the viewer. Cache blobs by connector, identity, generation, ID, variant, recipe and checksum. Deduplicate reads and prefetch one nearby viewport. Evict least recently used blobs above the lesser of 256 MiB or 10% of origin quota. Support no-persistence mode, stale offline display and explicit online-only writes. Use 320 thumbnails or placeholders on cards. Request the original when the editor or fullscreen opens, including when larger previews are missing. Keep Open original available for unsupported formats. Share the thumbnail action menu with the single-item editor. On thumbnails put fullscreen at top right and the menu at bottom right. Keep the reverse placement in the editor. Promote the existing kind selector to the toolbar. Since the catalog omits duration, use signed metadata-only video preload for visible cards online, limit concurrency, release media on exit and reuse successful durations in memory per open library. Center the length near the bottom with clearance for controls on small cards. Keep the menu above the image and usable on narrow screens without blocking video playback controls. Preserve the selection bar actions. Never attach connector headers to signed GETs.

Rotation uses the editor’s existing immediate save path and preserves pending field edits. For Trash or Restore, resolve any draft through the existing leave prompt, then use the current revision and the same reversible gallery mutation as the card menu. Continue editing cancels the move. A failed move keeps the editor open. Close only after success and reconcile the grid and selection. Escape dismisses the open menu before any dialog or fullscreen dismissal.

## Risks / Trade-offs

The shared sequence serializes commits and indexed facets increase write costs. Benchmark before bulk ingest. Full local search costs initial bandwidth and device space. Quota failure degrades to indexed browsing with a visible incomplete-search warning. Direct transfer keeps original bandwidth on the owner account. Revocation blocks future signatures but existing links can survive until expiry. Public hosting cannot guarantee protection from changed publisher code.

## Migration and rollback

Keep v1 frozen and backed up during conversion. Require separate v2 credentials, a fresh isolated table in building state and verified binding transition. Old writers can erase extensions despite a valid revision. Check counts, original hashes, derivative status, replay after interruption and converged facets before conditional promotion. Retain v1 and reconcile intervening writes before rollback. Roll back static releases by publishing a compatible complete build under a fresh version. Never downgrade the data schema automatically.

## Producer handover

The [proposal handover](photo-copy-handover.md) records the owner's decisions for the photo-copy agent. Producer code is outside this change.

## Readiness

The disposable rehearsal and local checks do not establish live conversion, 50,000-item end-to-end performance or pilot readiness. See [verification tasks](tasks.md) for evidence and remaining authorization boundaries. Do not repeat the one-off rehearsal or run live load tests. Deployment and migration require separate owner approval.
