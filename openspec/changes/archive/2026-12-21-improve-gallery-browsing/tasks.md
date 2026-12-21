# Improve gallery browsing tasks

## 1. Library settings and media

- [x] 1.1 Add the named library section, cache disclosure and checkbox to Settings. Keep general sound and About separate and preserve modal focus behavior.
- [x] 1.2 Extend IndexedDB operations for scoped consent, conditional writes, expiration, shared eviction and cross-tab disable and Forget. Surface persistence failures and retry.
- [x] 1.3 Connect bounded verified photo loading to editor and fullscreen, including cancellation, blob release and direct fallback. Keep videos, thumbnails and explicit actions separate.
- [x] 1.4 Suspend offline browsing, preserve drafts and pending saves, and resume authenticated synchronization safely on reconnect.

## 2. Browsing controls

- [x] 2.1 Implement validated view parsing and serialization, migrate tab restoration and retain explicit sorts when changing albums.
- [x] 2.2 Integrate committed history actions and restoration with controls, worker requests, partial indexing, selection, scroll, busy editors and library lifecycle.
- [x] 2.3 Preserve view URLs through release reloads and restrict shell fallback to supported entry queries. Keep refresh and private requests bypassed.
- [x] 2.4 Replace the album select with the searchable combobox, accessible match list, clear action and keyboard, pointer and touch behavior.
- [x] 2.5 Share measured column counts across grid layout and Auto paging. Preserve anchors and keep card overlays usable.
- [x] 2.6 Separate both range summaries from jump fields and sliders. Handle empty, partial and overlapping results.

## 3. Documentation

- [x] 3.1 Update docs/operations.md with library settings, device privacy, disabling and clearing, URL visibility, album search, navigation and the transition from cached offline browsing to reconnecting.
- [x] 3.2 Align docs/gallery-design.md with storage, history, layout and recovery decisions and record the user changes in CHANGELOG.md.

## 4. Verification

- [x] 4.1 Extend client tests with synthetic whole-file IDs, size boundaries, fixed TTL, quota, corruption, cache hits without signing, opt-out races and isolation. Verify direct actions, video playback and duration probes bypass original storage.
- [x] 4.2 Extend manager tests for query round trips, literal and missing labels, invalid values, UTC ordering, duplicate groups, album changes, page bounds and partial restoration.
- [x] 4.3 Extend tools/browser-check.mjs for large album lists, clear and Back, history coalescing, reload, library changes, keyboard focus, selections and drafts. Check both pagers during sync.
- [x] 4.4 Exercise settings in two tabs, failed writes, reconnect, identity rejection, shell updates and refresh bypass in the browser harness. Verify no original videos or signed links persist.
- [x] 4.5 Check actual card widths, column counts, anchors, tap targets and overlay clearance across the existing 320–1280 viewport and scrollbar matrix.
- [x] 4.6 Run npm run build, npm run test and npm run test:browser with synthetic data. Validate the change with openspec validate improve-gallery-browsing --strict. Deployment and live migration require separate explicit owner approval.
