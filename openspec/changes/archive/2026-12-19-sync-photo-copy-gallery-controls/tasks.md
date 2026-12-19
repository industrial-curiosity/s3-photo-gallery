# Gallery control implementation tasks

## 1. Review controls

- [x] 1.1 Align the editor menu and expand control in manager.css. Add the accessible fullscreen selection control in manager-editor.mjs and synchronize it with the existing editor and card selection.
- [x] 1.2 Bind and clean up gallery page arrows in manager.mjs. Release page-selection focus and handle fullscreen Space, repeats, video focus and guarded navigation.
- [x] 1.3 Start muted inline playback for newly opened editor and fullscreen videos in manager.mjs. Preserve manual control and playback state across view changes and signed URL renewal. Handle blocked playback and stop stale media on teardown.

## 2. Filtered selection

- [x] 2.1 Freeze complete ordered matches and support exclusions, recapture, clear, atomic manual page limits and duplicate action limits. Avoid repeated list scans and duplicate graph construction for large selections.
- [x] 2.2 Save and reconcile per-tab selection and anchor with library identity, partial indexing, quota feedback and Forget handling.
- [x] 2.3 Return to the clamped first selection position on actual membership loss from selection actions. Preserve position on unrelated updates.

## 3. Recoverable delivery

- [x] 3.1 Validate absolute label and Trash or Restore patches, count unchanged targets and partition ordered immutable operations by count and bytes with stable IDs.
- [x] 3.2 Extend library.mjs and storage.mjs with versioned action records, atomic admission and offset checkpoints, scoped cleanup, legacy recovery and memory-only handling.
- [x] 3.3 Deliver sequential manifests through the existing client. Handle lost responses, stale admission, partial errors, cache failure and revision-safe reconciliation.
- [x] 3.4 Integrate app.mjs refresh, lock, switch, reconnect and external completion. Keep busy state through recovery and protect drafts and shell activation.
- [x] 3.5 Display accessible cumulative outcomes and retry details. Reconcile only submitted selections, preserving failures, unattempted items and unrelated selections.

## 4. History and confirmation

- [x] 4.1 Warn and confirm above 1,280 selected items before admission. Preserve state on cancel or zero writes and clear history on the first oversized success.
- [x] 4.2 Group conditional undo and redo across manifests within the expanded snapshot budget. Handle partial replay, external invalidation and revision updates.

## 5. Documentation

- [x] 5.1 Update docs/gallery-design.md and docs/photo-copy-branch-review.md for shortcuts, selection limits, history, producer boundaries, recovery and costs.
- [x] 5.2 Record synthetic browser and interruption checks in docs/local-verification.md and user-visible changes in CHANGELOG.md.
- [x] 5.3 Update the review instructions in docs/operations.md and playback details in docs/gallery-design.md for muted autoplay, manual Play, transfer costs and playback continuity.

## 6. Verification

- [x] 6.1 Extend test/manager.test.mjs for 640, 641, 1,280 and 1,281 targets, byte boundaries, mixed tags, unchanged rows, exclusions, anchors, cancellation and partial undo and redo.
- [x] 6.2 Extend test/client.test.mjs and existing API fixtures for replay across boundaries, stale preflight, legacy work, checkpoint failure, reload, uncached sessions, competing tabs, generation changes and Forget.
- [x] 6.3 Extend tools/browser-check.mjs with desktop and mobile coverage for keyboard and pointer review, video playback, menu geometry, drafts, selection restoration, progress and retry. Retain thumbnail and duration regressions.
- [x] 6.4 Exercise 50,000 synthetic matches with exclusions and mocked multi-manifest delivery. Check scoped restoration, bounded rendering, exact totals and no new arrivals.
- [x] 6.5 Run npm run build, npm run test, npm run test:browser and npm run benchmark. Verify offline shell inclusion and strict OpenSpec validation. Keep all verification local.
- [x] 6.6 Use the WebM fixture in tools/browser-check.mjs to verify advancing playback in both entry paths and on navigation, passive grid probes, manual fallback on denial, pause and sound preservation, Space selection, URL renewal and cleanup during delayed loads on desktop and mobile layouts.

## Verification evidence

Build, unit tests, Chromium at 1280 and 390 pixels, benchmark and strict validation passed. The 50,000-match test delivered 49,979 targets in 79 manifests. IndexedDB recovery replayed the interrupted tail with the same operation ID. The offline shell includes the new modules. The local benchmark indexed 50,000 records in 147 ms and measured 125 ms p95 for filtering and sorting.
