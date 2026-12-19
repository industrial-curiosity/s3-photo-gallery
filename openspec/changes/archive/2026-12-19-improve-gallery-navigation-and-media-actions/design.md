# Gallery navigation and original downloads

## Context

The [proposal](proposal.md) covers the browser manager and one additive owner API feature. During snapshot loading, `static-website/library.mjs` can publish partial records every two seconds. In `manager.mjs`, draw updates view.start only for complete results, but worker replies and resize reuse it unconditionally. This explains a possible reversal after a click without requiring a live migration to test it. Both menus use mediaMenu. The frame stylesheet offsets its panel rightward inside a clipped stage.

## Goals / Non-Goals

Keep navigation responsive while results change, make date ranges easy to enter and let users save the current original from any item menu. Preserve the search worker, inclusive original-day filters, tab state, drafts and immutable catalog. This change excludes ingestion, image transformations and download history.

## Decisions

### Keep the requested position separate from the displayed slice

Keep the requested start in per-library session state. Track the effective start after clamping to the available results. Use the effective start for both pagers, item navigation and selection, including selection anchors. An explicit move from buttons, keys, jump, slider or size change records the effective destination immediately, including during partial results. Use existing final-page overlap and first-visible-item rules.

Automatic partial draws preserve a deeper restoration target until reachable or superseded by user navigation. Clamp and persist on completion. Preserve scroll for redraws and reset it for explicit page moves. Retain the latest worker request guard, filter resets and existing selection recovery. Keep numeric positions because an item can move or disappear as records arrive. Avoid replacing pager controls during a refresh between pointer press and click by updating existing controls in place and reading current bounds at activation.

### Separate calendar focus from filter state

The native [showPicker method](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/showPicker) has no initial-day parameter. Setting the input value would commit a second bound and cancellation is unreliable. Use an in-repository accessible calendar dialog for the two toolbar fields only, with labeled editable ISO date fields, calendar buttons and individual Clear actions. Retain typed entry, validate complete real dates and commit valid edits on Enter or blur. Leave invalid text flagged without changing applied filters.

On opening, focus the field's applied day, otherwise the other applied day, otherwise today. Clamp focus only to known library bounds. Use calendar-day arithmetic without timezone conversion. Allow month and year navigation, arrow keys for days and weeks, Page Up/Down for months and Enter, Space or tap to choose. Keep focus in the dialog, announce the month and restore trigger focus on close. Escape, Cancel and outside dismissal discard tentative movement. Choosing even the initially focused day commits just that endpoint through the existing filter change path. Never persist provisional focus. Preserve blank endpoints, inclusive comparisons and the worker's exclusion of undated items from bounded results.

### Sign a separate attachment

Advertise `download-original` in GET /v2/library. Pass a download callback from library.mjs through the manager to both menu callers only for capable connectors. On activation capture the item ID, close the menu and request a fresh link using the existing authenticated POST /v2/media-urls with variant `download`, one ID and the pinned catalogId and generation. Require both pins for this variant. Preserve the existing variants and response shape. No prefetch or reuse of viewing links.

In handlers/gallery/index.mjs validate the connector binding, ID and decoded library row before signing. Accept no client key, path or filename. Use the same owner bucket, media path, 900-second GET signer and no-store API response. Add ResponseContentDisposition for attachment only to the new variant using [S3 response overrides](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html). Supply a quoted ASCII fallback and UTF-8 filename* with percent encoding. Keep original playback and preview requests unchanged.

Use the saved capture date's first ten characters without hyphens and one space. Omit the prefix for an absent or zero date. Trim the saved title, falling back to the original name. Preserve the source's final extension once, case-insensitively removing a matching suffix before appending it. Keep other title punctuation such as periods. Replace controls, bidi overrides, separators and filesystem-reserved characters with underscores, strip trailing dots and spaces, guard reserved device names and use the media ID if the stem becomes empty. Cap the resulting name at 200 UTF-8 bytes on character boundaries, reserving room for the date and valid source extension. Never infer an extension from a missing one.

Use a temporary HTTPS anchor with no referrer and an isolated browsing context so S3 errors cannot navigate away from drafts. Rely on the signed header for cross-origin naming. Avoid buffering videos or using a form. Discard stale completions after disconnection or library change. Show offline, invalid-link and signing errors in the originating view with a retry action. Browser download UI owns transfer failures. Never claim that handing off a URL proves completion.

### Fit the menu inside its visible container

Keep the editor trigger beside fullscreen. Align the panel's right edge with the trigger and open toward the interior. Measure usable space against the stage or grid and viewport on opening and resize. Flip vertically or use a compact grid when constrained, with internal scrolling as a last resort. Retain keyboard focus, Escape handling and draft safeguards. A fixed negative right offset cannot account for clipping.

### Fit the original to the full viewport

The empty status output and the media stage previously shared the available height equally. At 1280 × 850 this left about 392 pixels of height for both photos and videos. In `manager.css`, pin the fullscreen stage to all four edges of the dialog. Overlay the header, navigation, selection, item actions and any status message. Keep the media centered with `object-fit: contain` and swap the fitting axes for quarter turns. Different aspect ratios can leave space along one axis.

Keep the editor's existing media element and signed viewing URL when toggling fullscreen. In `manager-editor.mjs`, read the image's natural dimensions on load or the video's dimensions when metadata arrives. Show `Original · width × height` in the fullscreen header and clear it on a media error. These values describe the browser's decoded source, independent of the viewport and display rotation. This needs no attachment request or new API capability.

### Require complete updates when safe

Install the complete same-origin shell before activating the worker and claiming clients. Compare the controller tag with the page on change and resume. Protect drafts, connection input, saving and interrupted operations in each tab independently. Retry the safety check locally while pending and reload once automatically when visible, online and safe. Keep IndexedDB and session state intact. Share the existing six-hour reservation across visible tabs, with a 30-second cooldown for focus, visibility and reconnect checks. Cache installation failure leaves the previous shell intact.

### Bound stored website releases

Build one immutable version directory and matching worker. Keep both BucketDeployment resources non-pruning. In website stacks only, use two CloudFormation custom resources sharing a CDK Provider and a deployment-only Node Lambda. Capture the current release.json tag before replacing the entry. After entry publication, verify the incoming tag, then page through the website bucket's v/ and sw- keys and delete only recognized obsolete gallery assets. Keep the captured tag even when a newer upload failed. A fresh bucket needs no seed. Repeated deployment of the live tag skips deletion. Ignore resource deletion and stale cleanup. Reject invalid metadata and surface partial deletion errors so retries can resume safely.

The provider handles CloudFormation responses and invokes the handler with generated IAM roles. Limit the handler to reading the website manifest, listing release prefixes and deleting versioned website objects. Both publishing paths use the same stack composition. This adds deployment-time requests, execution and logs without a scheduled job, external account setup or media permissions.

## Risks / Trade-offs

- A custom calendar adds keyboard and touch maintenance. Cover both directions and dismissal in the browser suite and verify the packaged offline shell.
- New records may change page membership. Assert the requested position and bounds independently of thumbnail identity.
- Signed URLs contain the suggested filename and grant temporary access. Keep them out of logs, caches, application storage and referrers. A retry requests a new signature. Downloads incur normal read and transfer charges.

## Migration Plan

Use the existing per-library owner API, allowed website origins and connector setup in the [operator guide](../../../../docs/operations.md). Deploy the API first with owner approval, reconnect and check the capability, then publish the versioned site and worker. An older site ignores the capability. An older API omits the action on connection. A stale capability after rollback yields a recoverable signing error until reconnect. Republish the prior shell with a fresh release stamp and restore the prior API if needed. Review the new website provider and grants before approval. The first successful rollout removes older website builds. Existing clients with optional updates need a normal reload to adopt automatic activation. Rebuild from Git with a fresh tag for rollback. No CORS or CSP changes, catalog writes, producer handover or data migration are required.
