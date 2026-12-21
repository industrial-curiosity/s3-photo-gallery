# Gallery interaction implementation and verification

## 1. Stable gallery updates

- [x] 1.1 Extend the browser fixture with delayed previews, recovery and partial results. Capture missed actions and preview teardown through the connected refresh path.
- [x] 1.2 Reconcile visible cards by ID, preserving unchanged previews, focus and scroll. Refresh metadata and action targets, handle failed loads and clean up changed or removed resources.
- [x] 1.3 Keep both pagers and keyboard paging usable during routine checks. Stabilize layout during activation and retain write protection, recovery and restoration rules.

## 2. Selection

- [x] 2.1 Add individual modifier toggles and additive Shift ranges with a separate transient item anchor, including checkbox activation and reverse cross-page ranges.
- [x] 2.2 Cover reordering, partial data, missing anchors, clear, reload, library isolation, frozen exclusions, manual limits, bulk return position and ordinary card actions in unit and browser tests.

## 3. Menu and responsive layout

- [x] 3.1 Replace the header lock button with the accessible menu, updating lock tests for one and multiple libraries and retaining cancellation and session cleanup.
- [x] 3.2 Build the Settings modal, local sound preference and fallback. Include the branded About section, release version and donation link. Test keyboard dismissal, focus, persistence, storage failure and offline opening.
- [x] 3.3 Check the header, open menu, filters, selection bar, both pagers and grid with long labels and active selection at 320, 390, 476, 640, 641, 768, 1024 and 1280 CSS pixels. Verify no horizontal overflow and at least 6 CSS pixels of clearance from the respective page and grid scrollbars with reserved and simulated overlay widths of 16 CSS pixels.
- [x] 3.4 Verify the menu before interaction while widening from 768 to 3840 CSS pixels at 100%, 108% and 150% scale. Check the open menu after resizing and horizontal panning, the aligned grid and pagers, and a 390-pixel window at 200% scale.

## 4. Playback

- [x] 4.1 Apply sound preferences when opening or navigating to videos in both views. Preserve manual Play after denial and playback state during view changes and renewal.
- [x] 4.2 Keep native fullscreen controls reachable on pointer movement and tap with idle hiding. Check selection, rotation, keyboard actions and short landscape layouts. Verify that fullscreen recovers the full viewport width when the gallery has a visible scrollbar.
- [x] 4.3 Add a short synthetic clip with audio and update muted-only assertions. Cover both defaults and overrides, blocked playback, manual recovery, delayed signing, cleanup and silent grid probes.

## 5. Documentation

- [x] 5.1 Update docs/operations.md and docs/gallery-design.md for selection, refresh, menu, lock, settings and sound behavior. Record verification steps in docs/local-verification.md and user-visible changes in CHANGELOG.md.

## 6. Verification

- [x] 6.1 Run npm run build, npm run test and npm run test:browser with local synthetic data.
- [x] 6.2 Exercise both pagers across delayed updates, including press before and release after a refresh, cancellation, resizing, retries and switching libraries. Verify stable image nodes and correct actions after reorder.
- [ ] 6.3 Verify audible playback and native controls on desktop and touch browsers. Record browser limitations and results for reveal, idle hiding and denied autoplay.

On 20 December 2026 the build, 65 unit tests and packaged browser suite passed. See [local verification](../../../../docs/local-verification.md#refresh-selection-and-settings) for the connected refresh and playback evidence. Desktop Chromium and emulated touch passed the native control and denied-playback checks. Task 6.3 still needs a physical touch browser and audible output confirmation.

Archived on 21 December 2026 with approval to leave task 6.3 open.

Deployment requires separate owner approval.
