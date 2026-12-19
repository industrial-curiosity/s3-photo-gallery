# Bring photo-copy review controls to the gallery

## Why

Gallery users lose their place when bulk changes shrink a filtered view and must leave fullscreen to select media. Reviewing thousands of matches also requires repeating the same edit every 640 items.

## What Changes

- Autoplay newly opened videos muted in the edit dialog and fullscreen. Keep playback controls available and preserve playback state when switching views. Playing originals automatically can increase transfer costs.
- Match photo-copy through 71bb4e7 for gallery page shortcuts, fullscreen selection, adjacent editor controls and return to the selection start after removals.
- Let users freeze all filtered matches, exclude items or pages and apply labels, Trash or Restore with live outcomes and recoverable progress.
- Keep ordinary selection and duplicate linking capped at 640. Group undo and redo through 1,280 selected items. Warn before larger changes clear history.
- Preserve existing thumbnail placement, centered durations, draft protection, mixed tags and retry behavior. Exclude migration controls, import, readiness and producer activity reporting.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `gallery-manager` gains keyboard review, selection snapshots and recoverable multi-batch edits with explicit history limits.

## Impact

The gallery PWA, its tests and detailed documentation change. Owners making larger edits incur more existing API requests, catalog reads, writes and receipt storage. No new infrastructure, runtime dependency, provider registration, publisher trust, authentication, catalog schema or API changes are needed. No photo-copy handover or storage-usage proposal changes are required.
