# Gallery review and bulk edit design

## Context

The [proposal](proposal.md) follows photo-copy 41ad867 and c057844 for media controls, 78d7e71 and 6f425df for keyboard review, 59e3dfc for positioning, d7a8ceb for feedback and 71bb4e7 for filtered selection. The source app has a server workspace. This gallery already has an ordered local result vector and an authenticated v2 batch API.

The existing app mounts the manager after connecting. Its refresh path resumes a pending batch before synchronization. The library saves one manifest and offset, accumulates successes in memory and returns them after the final response. The handler validates up to 640 revisions at admission and processes ten operations per response. The manager counts two snapshots per changed item against a 1,280-snapshot history budget.

## Goals / Non-Goals

Enable uninterrupted review and one logical action across the complete filtered library, including a 50,000-item library. Preserve per-item revisions, library isolation and conditional history. Keep producer jobs, storage measurement, infrastructure and cloud contracts outside this change.

## Decisions

### Use the existing manager and editor

Bind page arrows for the mounted manager only, reuse the pager including its overlapping last page and remove listeners on teardown. Release focus after page selection. Route dialog arrows to existing guarded item navigation. Ignore handled, composing or modified events, editable controls, open menus and unrelated dialogs. Keep slider arrows native. In fullscreen reserve unmodified Space for selection, including video focus. Prevent scrolling, repeated toggles, native checkbox double activation and video keyup playback. Retain pointer playback and accessible action activation.

Place the editor menu beside expand at the top right in both modes. Put a labeled fullscreen checkbox inside the stage outside the hidden form, above video controls. Bind both checkboxes to one manager selection and refresh them on navigation, failure and exit. Keep grid geometry and existing draft prompts.

### Start playback once per opened video

Use the shared large-media path in manager.mjs for the editor and direct fullscreen. Set muted and inline playback before attaching the signed original, retain native controls and request playback once when mounted. Keep grid previews and metadata probes passive. Use the existing editor stage when changing modes so manual pause, sound, position and drafts survive. Fullscreen Space still toggles selection.

Handle autoplay denial separately from signing and decoding failures. Leave Play available on denial. Preserve the existing unavailable message and Open original fallback for actual media failures. Renew expired URLs through the existing authorized path, preserving playback intent across source replacement. On release pause and detach the source, cancel pending handlers and ignore late signing, renewal and playback completions. No new media endpoint, permission or URL persistence is needed.

### Freeze the local result order

After indexing completes, capture the filtered and sorted unique ID vector and use sets for membership and exclusions. A live filter would silently enroll new arrivals. Enable select-all only across multiple pages. Reject ordinary page additions exceeding 640 as a unit. In snapshot mode allow rechecking only captured, still eligible IDs. Explain how to recapture new matches. Skip duplicate graph work above 640. Clear on filter or sort change, explicit clear or empty selection. Preserve through resizing and paging.

Record the first selection's numeric page start, including when selecting all from a later page. Retain it through retries. After applying confirmed selection changes compare submitted membership before and after completed reindexing. Return to that start with zero scroll only for actual removals, clamped by the pager. Ignore partial indexing, unrelated sync and individual edits. Release the anchor after the final comparison when selection empties.

Use the existing per-tab view with catalog and generation guards. Store ordered IDs, exclusions and start separately from frequent scroll writes. On quota failure invalidate stale saved selection, keep the live selection and warn about reload. On reload reconcile against the complete index before enabling actions. Purge on Forget across tabs. Never store credentials or manifests in the view.

### Deliver a logical action through bounded manifests

Use the existing authenticated library client and save/resume path. Freeze submitted rows, revisions and order. Validate all resulting absolute patches before dispatch, including retained partial tags. Count unchanged rows separately. Skip empty writes. Confirm above 1,280 submitted items before accepting any nonempty edit. Prevent competing submissions and shell activation during work. Keep single-item editor PATCH behavior.

Partition changed rows in order at 640 and a conservative 1 MiB serialized request budget including the envelope and offset. Give even a one-row tail a batch ID. Persist stable operation IDs, manifest boundaries and expected revisions before sending anything. Raising the service limit would expand preflight work and require coordinated API upgrades. Feed one manifest at a time to the existing batches route, advancing by returned offset. Update accessible counts after each response. Track outcomes by operation ID, including failed IDs and unchanged targets. Keep error detail bounded on screen with access to the retry selection. Merge confirmed rows by revision and synchronize through the normal cursor. Avoid repeated full reindexing per ten rows.

### Recover confirmed outcomes

For cached libraries use versioned records in the existing local IndexedDB store under the connector, catalog and generation prefix. Atomically admit one action, store immutable parts separately and checkpoint each response's outcomes and next position together. Include the initiating tab's selection token and retain a completion summary for that selection through reconciliation. Keep the existing legacy batch key readable and drain it first. Use a separate action key so prior clients cannot submit the envelope. Serialize with the existing library lock and compare action ID and cursor inside each storage transaction, including without Web Locks. Ignore stale completions. Concurrent identical deliveries rely on v2 receipts. A different tab may finish recovery but must not inherit selection or history.

Fail before writing if durable admission fails. Stop dispatch on checkpoint failure. Replay the last unacknowledged offset with identical IDs after reconnect, reauthentication or reload in the same generation. Preserve retry backoff. On per-item errors continue counting outcomes. On definitive manifest rejection stop, report the rejected part and untouched remainder separately and reconcile before a user retries with fresh IDs and reviewed revisions. Never replace ambiguous requests with new IDs. Keep progress visible through refresh. On lock or switch abort delivery. On Forget purge the namespace and prevent late callbacks from recreating it. Uncached mode uses memory only. Warn before submission that closing loses recovery, and refresh before a fresh attempt.

### Bound conditional history by item count

Retain 50 entries per direction and increase the budget per direction to 2,560 snapshots. Evict whole oldest entries. For at most 1,280 submitted items build one inverse from confirmed successes and their prior field values. Use the same partitioning and revision checks for undo and redo. Move only successful inverses to the opposite stack, retaining unresolved work for review. Preserve distinct mixed labels and refresh prior revision references. Clear redo on a new successful edit. Above the threshold clear both stacks on first confirmed mutation, including partial success, and never add a partial undo. Cancellation, a no-op or total rejection preserves history. History stays tab-local and in memory. After reload or external completion reconcile selection and results without reconstructing old history. Invalidate stale history on external changes.

## Risks / Trade-offs

Large actions take many requests and can partially succeed. At 50,000 changed items the ten-item response limit requires at least 5,000 requests. Show progress and retain unresolved work. Bound main-thread work with set lookups, paged rendering and incremental checkpoint writes. Test quota failures and interruption at manifest boundaries. Existing owners pay for actual API and catalog work. No external callbacks, provider setup or producer changes are involved.

## Migration Plan

Ship in the normal versioned static shell, including any new module in the offline build. Connect through the existing owner credentials and verify catalog identity before recovery. Exercise legacy pending work and new action recovery with synthetic records. Drain outstanding actions and close older editing tabs before rollback to the prior shell. If interrupted, reopen the compatible shell to reconcile retained work before further edits. Rollback cannot reverse confirmed cloud writes. No catalog migration or live deployment is authorized.

## Open Questions

None. Browser behavior, scale and recovery checks in the task list are implementation acceptance tests.
