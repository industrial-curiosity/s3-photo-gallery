# Gallery browsing design

## Context

The client opens a pinned connector in `app.mjs`, synchronizes records through `library.mjs` and queries a local worker from `manager.mjs`. The manager restores a tab snapshot over its date default and silently sets album order. The pager places a detached dash before the end position. Fixed column thresholds make Medium expand to a single large card on phones.

## Goals / Non-Goals

Make a committed view reproducible, thousands of albums searchable and repeated photo viewing cheaper on trusted devices. Keep existing direct media actions, selection limits, duplicate grouping, PWA updates and catalog v2. Exclude video storage, offline browsing, server searches and cross-device settings.

## Decisions

### Scope private data to the active library

Mirror the playlist-specific section in Proper YT Music Shuffle's settings dialog. Show the library name and “Cache original photos on this device” above General settings and About. Keep autoplay global. Explain the limits, readable device data and removal on disable. Use an independent, initially false preference per connector, catalog and generation. The connection form's metadata and preview choice grants no permission for originals. Explain the separate choices there.

Use the existing IndexedDB local store for consent and previews store for explicitly tagged original blobs under a distinct namespace suffix. This preserves prefix deletion on Forget and the existing database version. Read consent and commit changes to both stores atomically, including checking a matching opt-in revision before admitting a late write. Broadcast changes to open tabs. On persistence failure show the actual saved state and a retry action. Never report a successful purge on failure.

Only the large image branch in the manager uses a dedicated photo loader. Keep the current signed URL function for videos, duration probes, Open original and attachment delivery through its separate download action. After online unlock and identity validation, check fresh entries before signing. Key by namespace and immutable whole-file ID. Accept positive catalog sizes through 10 MiB. On a miss use the existing media-urls original variant and private S3 GET with the preview fetch protections. Bound the body, check complete length and SHA-256 against the ID, and share one in-flight load. Never display a known mismatch. Evict bad hits and retry from source once. On unreadable storage or blocked cross-origin fetch use ordinary signed display without persistence. A failed write still permits display of verified bytes. Stop obsolete work and revoke viewer blob URLs on release.

Expire at insertion plus 24 hours even on repeat reads. Sweep expired entries on open and write. Extend trim across both kinds under the smaller of 256 MiB and 10% of estimated origin quota. Remove expired entries, then least recently used originals, then least recently used previews. Skip new persistence if quota is unknown or insufficient. Keep the service worker free of private data.

### Keep the shell available

Replace the encrypted offline unlock shortcut and cached grid notice with Offline. Suspend gallery interaction during loss of connectivity, preserve draft and pending operation state, and keep Lock available. Retain the existing header measurement age and offline status where available. On reconnect resume the normal pinned library check and synchronization, respecting busy edits. Prompt when credentials are needed. Denial or identity mismatch follows existing lock handling. Distinguish connection loss from an online API error.

Allow only recognized gallery queries on same-origin entry navigations through the existing network-first worker path to show the installed shell's Offline message. Use the clean entry as fallback, never cache a query response. Keep unknown and refresh queries, authenticated requests and media bypassed.

### Represent a committed view in the URL

Use one parser and serializer at the manager boundary. For example, `?album=summer&kind=image&sort=date-desc&start=41&limit=20`.

| Parameters | Contract |
| --- | --- |
| status, q, kind, album | active (default), trash or duplicates, search text, image or video, and canonical album key |
| category, tag, uncategorized, untagged | Literal labels or independent missing flags set to 1, with missing taking precedence |
| from, to | Inclusive original calendar days in YYYY-MM-DD format |
| sort | Comma-separated unique field-direction pairs using existing field keys and asc or desc |
| size, limit, start | small, medium (default) or large, auto (default) or 20/50/100, and a positive one-based first position |

Encode values with URLSearchParams. Ignore malformed fields and reversed date ranges, discard unknown sort keys and duplicate fields after the first, and default to date-desc. Retain unrelated parameters. Always emit a start, including 1, to distinguish a default history entry from an initial bare launch. Preserve the query through release reloads. Never include credentials, endpoints, selection, draft text or signed links.

On explicit navigation use only URL values and defaults. For a bare initial launch restore the current library's tab view and replace the entry. Ignore legacy implicit sort on first migration and clear selections if their ordering changes. Keep scroll and local binding in history state. Treat unbound URLs as filters for the normally unlocked library. On a switch restore that library's own view. A mismatched historical binding cannot unlock, switch or apply another library's state. Restore the active entry instead. Respect lock, abort stale worker replies and defer view changes behind active editors or batches until safe.

Push once per committed user action. For live search push the first change and replace subsequent typing until blur, Enter or another action. Commit sliders on release. Replace automatic corrections. On popstate restore controls and worker results without a new push. Filter and sort changes clear selection and reset position for new actions. History restores the requested position. Keep page selections across position changes. Wait for complete results before permanently dropping unavailable albums or clamping deep starts. Retain duplicate groups first, UTC capture order within groups and stable ID ties.

### Search albums locally

Reuse the worker's existing key and label list. Use an editable combobox with a labelled listbox, expanded state and active descendant. Filter case-insensitive label substrings locally, keeping a scrollable window of matches around the active option. Provide the full match count and accessible positions. Keep input focus, allow native text editing and suppress gallery shortcuts. Only explicit selection or clearing commits. Preserve draft text during index updates. A native select lacks substring search and a separate clear action.

### Fit the available grid

Use the inner grid width after gutters, padding and scrollbars. Interpolate minimums linearly between 390 and 768 CSS pixel viewport widths, clamped outside that span. Small stays 112px, Medium grows from 140 to 186px and Large from 280 to 384px. Use the largest column count fitting these minima and 12px gaps, at least one, bounded by the Auto cap. Center Medium tracks capped at 210px. Allow one card to shrink to available space. Use the same count for Auto, retain fixed counts and preserve the first visible item across resizing. Render a complete range separately from the jump input. Keep arbitrary jumps and the overlapping final page.

## Risks / Trade-offs

- Browser history and site logs can retain readable filters. Keep the existing no-referrer policy and explain this exposure. Clearing the filter cannot erase older entries.
- Photo verification costs memory and can delay first display. Bound reads, avoid prefetch and keep direct viewing available. Expiry prevents reuse immediately. Physical cleanup waits for app activity.
- Concurrent synchronization can invalidate positions. Keep the requested start separate from the temporarily displayed start until completion or deliberate navigation.

## Migration Plan

Publish one complete client release through the current release workflow after approval. Existing connectors start opted out. No owner API deployment, producer handover or catalog migration is required. Explain the end of offline browsing in the upgrade notes. Before rollback disable caching and purge originals on opted-in devices since older clients do not enforce expiry. Restore the previous complete shell via the existing release process. Older clients ignore view parameters.

## Open Questions

None.
