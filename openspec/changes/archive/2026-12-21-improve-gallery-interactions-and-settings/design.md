# Gallery interaction design

## Context

The shell mounts one manager per connected library. Online refresh checks for unfinished operations before library sync publishes cached, partial and complete results. Each accepted worker reply calls draw, releases every preview and replaces the grid. This explains the flash. The pagers already persist, but recovery makes them inert and changing status and toolbar heights can move them. The precise missed-click sequence has yet to be reproduced. Existing browser checks publish directly to the manager with null previews, bypassing those conditions.

## Goals and non-goals

Support uninterrupted browsing and additive selection during sync, audible playback by preference and a compact responsive shell. Retain the current worker, pagination rules, native video element, connector and authorization flows. Keep library synchronization separate from software updates. No catalog changes, producer handover, remote preferences or payment integration are needed.

## Decisions

### Update the displayed page incrementally

Keep the last accepted result order and its matching records together for rendering until the latest worker response is ready. Ignore stale replies. Reconcile only the visible page by media ID inside the mounted manager. Keep unchanged nodes in place, update metadata, labels, duration, selection and rotation separately and resolve actions against current IDs and records. Avoid stale index or revision closures after reordering. Reuse the preview while status, recipe and hash for size 320 match. Retire removed or changed resources once, ignore late completions, revoke retired URLs and retry failed previews on a later refresh. Destroy all retained resources on leave. Skipping a whole redraw based only on IDs would leave changed metadata stale.

Keep both pager nodes and their handlers. Allow read-only paging during routine recovery checks while retaining guards on mutations, history and unresolved writes. Apply the same rule to keyboard paging. Preserve the existing user override of partial restoration, last-page overlap, scroll and bulk return behavior. Use the displayed page for selection. Avoid shifting controls during activation by keeping status space compact and stable and deferring layout-changing updates during a pager press until click or cancellation. Release on outside release and blur too. Never replay clicks or apply a second movement after a worker reply. Recovery errors must release temporary guards while preserving genuine interrupted work.

### Select against the displayed order

Use one click path for modified thumbnail, caption and checkbox actions, avoiding a second checkbox change or unintended text selection. Keep plain activation, keyboard checkbox use, menus and expand buttons independent. Use Command on macOS and Ctrl on Windows and Linux. Keep a transient grid item ID separate from the saved numeric bulk return position. Set it on individual selection, invalidate on removal, clear or context change and retain through paging. Resolve both endpoints in the displayed order at activation. If absent, seed with the target. Add the inclusive slice atomically through existing selection checks and synchronize counts, boxes and tab storage. Never expand a range on subsequent sync. Persist selected IDs as today, without persisting the gesture across reloads.

### Keep settings in the shell

Use a labeled disclosure button with focusable actions and a native modal. Retain the existing multi-library selector, switch guard and lock routine. Close overlays when leaving. Use the active label even with several connectors. Reuse the packaged film icon and build version. Adapt the reference project's centered About layout and support row to cream and teal, stacking the row at narrow widths. Only an explicit external link opens the donation page with noopener and noreferrer. Offline use of Settings requires no external request.

Store a boolean under gallery.autoplaySound in origin-local storage, defaulting to on for missing or malformed data. Apply changes immediately for subsequent opens, retaining a tab fallback on storage failure. The setting follows this site across libraries, separate from credentials and library data. A per-library setting would require repeating the same choice.

### Preserve native playback

Set muted from the preference when creating each review video. Keep inline playback and native controls on the same element through fullscreen transitions. Delegate movement, tap and idle timing to the browser to preserve platform media controls. Keep overlays clear of the control strip, including rotated media, and leave pointer events available to the player. Keep Space selection and arrow navigation outside interactive controls. On policy denial leave Play accessible without automatic retries or silently switching to muted playback. Retain pause, volume, mute and position on URL renewal. Cancel late playback after navigation or close.

### Fit available width

Use shared gutters for the header, status, menu, storage details and gallery. Allow at least 24 CSS pixels on each side and respect larger safe-area insets. Reserve a stable page scrollbar gutter while browsing. Let related fields wrap together and keep the slider and page size controls usable.

Pinch zoom can leave the layout viewport wider than the visible window. The shell tracks the visual viewport’s width and horizontal offset on resize and scroll. Apply these bounds to the connected gallery so the header, filters, pagers and grid move together. Keep ordinary page sizing available when the browser has no visual viewport API.

An overlay scrollbar can obscure a control even when the page has no horizontal overflow. Reserve 18 CSS pixels inside the grid’s right edge for overlay clearance and subtract that padding from the grid’s client width when calculating columns. Measure the outer controls against the page edge and the card actions against the grid edge. Check both with a reserved scrollbar and with a simulated 16 CSS pixel overlay.

Keep the page scrollable while browsing. Only while fullscreen is open, suspend background scrolling and release the reserved page gutter so the viewer can use the entire viewport. Restore the browsing layout on exit.

## Risks and verification

A cached preview can mask a teardown. Assert image node identity, source continuity and load counts with delayed successful previews. Exercise real refresh and recovery via the connected shell as well as deterministic manager updates. Verify no stale action after reorder. Use a synthetic audio-bearing clip alongside the video-only duration fixture. Browser policies and native control timing differ, so exercise actual pointer and touch reveal, idle hide and manual play in desktop and mobile browsers alongside Chromium automation.

## Migration and rollback

Ship through the normal versioned website release after approval. Existing users default to sound on. No data conversion or operator setup is required. Roll back by publishing the prior client through the existing release process. It ignores the extra preference and uses its previous muted behavior.
