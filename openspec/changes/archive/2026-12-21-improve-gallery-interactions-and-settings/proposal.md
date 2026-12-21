# Gallery interactions and settings

## Why

Library updates flash already loaded thumbnails and users report missed page clicks during those updates. Selecting many photos takes repeated clicks, controls crowd the right edge and every video opens muted.

## What Changes

- Keep loaded previews visible and both pagers usable while results arrive.
- Add inclusive Shift ranges across pages and individual Ctrl/Cmd toggles without losing earlier selections.
- Keep the header, filters, selection bar, both pagers and card actions clear of page and grid scrollbars, including overlays. Give fullscreen the entire viewport.
- Put Settings first and the named library lock last in a hamburger menu. Show the gallery logo, release version and an optional Industrial Curiosity donation link in About.
- Start editor and fullscreen videos with sound by default. Remember the muted alternative and reveal fullscreen controls on movement or tap.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `gallery-manager` covers grid stability, page actions, selection gestures, responsive browsing and playback.
- `gallery-client` covers the responsive header, library menu, preference and About dialog.

## Impact

This repository's browser client, tests and operator guidance change for hosted and self-hosted galleries. No new resources, dependencies, operating fees, credentials or publisher trust changes are required. Normal site delivery charges continue. Donations use an external link only. Existing access and lock semantics, owner APIs, media delivery, release checks and photo-copy remain unchanged.
