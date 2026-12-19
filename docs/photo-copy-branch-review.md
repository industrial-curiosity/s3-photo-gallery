# Migration manager regression checklist

Reviewed all 74 commit subjects and file changes from origin/main 0d91f2a (also therightstuff/main and the merge base) through google-photos-import-fixes-and-ui 8dbb29c. The checkout has no local main. This is a behavioral synthesis using the final LOCAL_LIBRARY.md, internal/catalog Go handlers, web/app.js, index.html and regression test names. No runtime UI comparison was performed. Each commit appears once below. Later decisions supersede intermediate behavior.

## Gallery follow-up through 71bb4e7

The gallery adopts muted inline autoplay, adjacent editor controls, arrow navigation, fullscreen Space, selection anchors and frozen filtered results. Ordinary selection and duplicate actions retain their 640-item ceiling. The owner API accepts sequential manifests with recovery and reports progress after each response. Larger selections increase API and receipt costs. The gallery excludes migration controls, producer activity, import and readiness. See [review and recovery](operations.md#review-and-edit-media).

## Gallery acceptance cases

| Commits | Preserve or adapt |
|---|---|
| c3eeb1c 4bf0f9c fc7949f 5276aef | Resume the right library with its own settings. Source switches isolate results. One identical imported asset can belong to several sources and shares edits. Restore the selected connector without mixing caches. See R1. |
| b9f435e 29b75e6 078c81d 3ec6cb8 | Render current-page thumbnails. Mirror controls above and below the scrollable grid. Halve or double widths with caps of 40, 160 and 640 items. Round down to whole rows on resize. First, previous, next, last, slider and Enter on a one-based position agree. Overlap the last page to fill it. Retain filters, sorting, size and anchor per tab and library. Preserve cross-page selection to 640 and select-page behavior. See R2. |
| 4a416b7 c10573e ef29713 1e1c9f3 | Apply filters automatically. Fit sort controls without clipping. Default to newest timestamp. Ordered Then by fields break ties, finally ascending ID. Support album plus number, category, media type, size, timestamp, title and migration state where available. Show matched and distinct whole-library totals. Date bounds reflect other filters, ignore missing dates and stay stable when changing either inclusive endpoint. |
| e95fcc9 7f3dd64 5503f47 749a838 f5d502f | Search case-insensitive substrings across name, title, description, permitted path labels, category and tags. Exact category and tag filters. Title defaults back to filename on blank. Multiline description. Limit title to 1,024 and description to 16,384 UTF-8 bytes. Reveal date only on request, focus it, allow hiding and reopening, restore blank on hide. Save changed instants only. Preserve manual overrides. Save, discard or continue editing on close, backdrop and Escape. |
| f7494e7 8995ca2 0557196 | Category preserves case and remains suggested after last use. Trim to 100 bytes maximum. Trim, lowercase, deduplicate and sort tags, at most 50 entries of 80 bytes each. Retire after last use library-wide. Filter both comboboxes, show all on Down, navigate by arrows, accept with Tab or Enter, Escape closes suggestions first. Keep list inside dialog. Comma opens next suggestions. Keep All tags unfiltered and clickable. Bulk editing replaces only categories and tags with an explicit effect summary. |
| d77fcd4 2d36e79 210c9e2 | Reversible Trash and Restore on cards, editor and selection. Hide trashed items by default across sources, retain bytes and edits. Local edits can grant readiness unless explicitly revoked. Editing trashed items leaves them trashed. Refresh during jobs and distinguish staged results. See R1 and R3. |
| 46912f1 2642459 0c10cbf a37a120 737b20d | Scroll the gallery independently. Preview early video frames and playable media in editor. Handle mislabeled images and HEIC. Fullscreen from cards and editor. Overflow menus rotate either direction by 90 degrees immediately, center the result for photos and videos and preserve original bytes. Keep progress visible during date processing in the importer. |
| fefb83f 6b41403 a7e0fe3 c28bf82 | Navigate in result order across page edges from editor and fullscreen. Prompt for edits before moving. Stabilize editor height and arrow positions. Arrow keys navigate outside text and interactive controls. Preserve scroll when Trash shifts the final page, including when a filter empties. |
| 1aca65d 8dbb29c | Derive album choices by source and review status. Merge numbered folders such as taglit(1) with taglit. Select Album + number automatically. Use trailing parenthesized numeric copy before extension, unnumbered first ascending, 4 before 17. For multiple memberships use the earliest matching position. Keep names unchanged. The orange UNSET badge stays in the migration tool only. Fall back to All albums with status retained when last member leaves. |
| cd8e761 0a41bfb 1127c48 c047b33 | Filename grouping was superseded. Use encoded payload SHA-256, distinct from whole-file ID. Filter before grouping and paginate afterward. Exclude Trash, hide singleton groups immediately, order groups by hash and cards by chosen sort. Persist hashes, reuse across imports and backfill gaps. Report checked, groups, skipped, current file and elapsed time. Stop returns to All except trash and retains work. Never silently fetch thousands of originals to recompute. Warn that playback metadata can differ and re-encoding can defeat matches. |

### History and verification

Follow 46912f1's final documented history rules. Footer Undo and Redo, Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z outside editable fields. Group a batch into one change. New edits clear redo. Limit each direction to 50 changes and 1,280 snapshots. The local app shares history between tabs and clears it on restart, import, migration or refresh. Its undo never reverses a remote write. See R3 for the proposed web behavior.

Use the sibling tests TestHTTPGallerySizesAndBatchReview, TestHTTPMediaSortByFieldAndPriority, TestHTTPAlbumFilterAndNumberSort, TestHTTPAlbumChoicesByStatus, TestHTTPUndoRedoCatalogChanges, TestMediaDetailsEditSearchAndSync, TestHTTPDuplicatesOnly and TestAWSDynamoPaginationAndConditionalSave as fixture references. Verify the interaction cases above with a real browser and keyboard.

## Producer and environment fixes

These remain responsibilities of photo-copy. They explain which results the gallery must preserve.

| Commits | Decision |
|---|---|
| ef6a84f b0edc4a 8471500 807b216 078dbd3 | Retain safe transfers, guided private bucket and table provisioning, explicit transport policy limitations, credential and migration warnings and confirmed local restart. Show owner deployment prerequisites in the gallery. No remote administrative setup API. |
| 74ac5b2 17c2529 36bc721 d2e9ade ffd225a | Preserve startup interface preference, native folder picker fallback and local activity feedback in the importer. Wait for the correct new job in browser tests. Website uses connector selection. |
| 30bafa2 d86a0bd 32a95d2 1edd2ca | Persistent local log, severity filtering, pagination of matches, live progress, advance phase announcements and unresolved-date warnings. Gallery shows safe per-item warning codes and local operation status. Keep raw logs on the original machine. |
| 607c539 fc1ad26 c38becf c19ce22 cb66530 30e7e1c | Preserve source-specific date recovery, original JPEG capture dates, year-folder duplicates, numbered sidecars across ZIP parts, edited variants and rewritten copies. Gallery must read resulting dates without recomputing from file modification time. |
| 57f2791 285fff0 3532884 864c43b 0f91f4e 8a839b6 | Confirm a single import, support staged clean and combined imports, exact decoded JPEG pixel recovery, hide and dismiss progress, album title prefixes and camera dates ahead of upload dates. Automatic repairs moved into Import. Preserve explicit manual date editing. Pixel repair matching differs from duplicate grouping. |
| 5263ef4 | Preserve truncated MP4s when XMP insertion is unsafe. Display preview failure without altering the original. |
| 34fd4de 5b440c2 3dee18f fcefd06 c82a255 d991981 a170053 571b36b c1da5ef | Devcontainer state, shared agent directory permissions, SSH agent forwarding, host Codex state, Node/npm tools, host build verification, shared guidance, troubleshooting and handovers concern development operations only. No runtime capability is implied. |

## Owner review

The commits establish the observed behaviors. The intended scope of the following choices across independent devices is unclear.

* **R1 — Sources and approval.** Trash is independent in each application. Verify all four local and cloud combinations survive migration, refresh and Restore. Confirm pseudonymous source aliases and local-only migration approval. Never infer approval from a gallery edit.
* **R2 — Position boundary.** LOCAL_LIBRARY.md reserves the final start for Last. Recommend allowing typed positions through count minus page size plus one, including the final full page. Confirm if the distinction is deliberate.
* **R3 — History.** Use idempotent batches with resumable per-item outcomes. The gallery groups confirmed successes up to 1,280 submitted items, keeps history tab-local with cross-tab invalidation and clears history on the first confirmed mutation above that limit.
* **R4 — Date semantics.** The local filter formats the stored calendar date while the date editor serializes changed instants in UTC. Confirm whether travel photos must stay on the original local day across time zones. Preserve original offsets until decided. Consider a separate capture-day key if required.
* **R5 — Manipulation boundary.** The branch edits metadata, rotates non-destructively and trashes reversibly. Is any additional byte-level manipulation intended? Crop, transcode, permanent delete and overwriting originals have no equivalent in the reviewed manager.
* **R6 — Device storage.** Fully self-hosting is recommended. Public PWA use is opt-in with risk acknowledgement. Confirm encrypted key persistence and default thumbnail caching on personal devices.
* **R7 — First visit.** Confirm whether indexed timeline, category and tag browsing during initial sync is sufficient, or whether album, duplicate and substring queries must also be complete immediately on a new device. This determines additional producer indexes before bulk migration.
