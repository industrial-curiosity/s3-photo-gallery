# Implement gallery navigation and media actions

## 1. Navigation and dates

- [x] 1.1 Add a deterministic partial-snapshot fixture to tools/browser-check.mjs. Interleave refreshes, pointer down and up, resizing and completion with navigation and assert the visible IDs, both positions and selection.
- [x] 1.2 Separate requested and displayed starts in manager.mjs. Update both pagers in place and cover keyboard, jumps, sliders, page size, overlapping last pages, automatic clamping, tab restoration and library switching.
- [x] 1.3 Implement the toolbar calendar dialog, temporary focus, typed day validation, clearing, accessible controls and styles. Keep the editor timestamp field independent.
- [x] 1.4 Exercise both date orders, same-day selection, cancel, keyboard navigation, invalid dates, bounds, offsets, undated rows, retained open-ended filters and reloads in browser tests.

## 2. Download delivery

- [x] 2.1 Add filename and disposition tests to test/api.test.mjs covering empty fields, zero dates, offset dates, Unicode, dangerous characters, long titles and extension handling.
- [x] 2.2 Extend the library capabilities and signedReads in handlers/gallery/index.mjs with the single-ID pinned download variant and safe attachment naming.
- [x] 2.3 Verify actual handler responses, signer inputs, expiry and rejection of unauthorized, malformed, forged, stale and foreign requests. Recheck ordinary viewing and preview signing.
- [x] 2.4 Wire capability-aware downloads via library.mjs and both menu callers. Handle disconnection, stale responses, offline state and retry without touching drafts or persisting links.

## 3. Menu layout and fullscreen review

- [x] 3.1 Add the labeled download icon in manager-icons.mjs and constrain panel placement in manager.css and the shared menu logic on open, resize and rotation.
- [x] 3.2 Exercise thumbnail, normal and fullscreen menus for active and trashed items at desktop, narrow portrait and short landscape sizes. Check every action against clipping bounds, focus return, touch, keyboard and dirty drafts.
- [x] 3.3 Use a separate mock media origin and browser download events to check filenames and original bytes for photos and videos. Verify no credential or referrer forwarding, cached links, unsolicited requests or downloads after switching libraries. Cover retry and older APIs.
- [x] 3.4 Fit original photos and videos to the full viewport in manager.css. Overlay controls and messages, preserve aspect ratio and show decoded dimensions in manager-editor.mjs. Clear dimensions on media errors.
- [x] 3.5 Check fullscreen photo and video bounds against the viewport, compare the Original label with browser-reported dimensions and verify rotated image sizing after resize in tools/browser-check.mjs.

## 4. Documentation

- [x] 4.1 Update docs/operations.md for one-sided ranges, navigation during sync, fullscreen sizing and resolution, saved filenames, browser transfer errors and API upgrade order.
- [x] 4.2 Update docs/gallery-design.md and docs/local-verification.md with the implemented contract and reproducible checks.

## 5. Verification and release

- [x] 5.1 Run npm run build, npm run test and npm run test:stacks. Check the owner handler, unchanged media permissions, website grants, synthesis and read-only template diff.
- [x] 5.2 Run npm run test:browser with Playwright Chromium against the packaged shell. Verify offline calendar availability and the new scenarios alongside existing regressions.
- [x] 5.3 Record validation results and rollout and rollback instructions. Require explicit owner approval before deployment or live migration. Neither is required for local verification.

## 6. Required client updates and website retention

- [x] 6.1 Coordinate launch, resume, reconnect and periodic checks. Activate complete builds and reload outdated tabs safely without a refresh button.
- [x] 6.2 Test automatic activation, drafts, saves, multiple tabs, offline recovery, cooldown and failed installs.
- [x] 6.3 Package the current build and retain two published releases through scoped deployment-time cleanup in website stacks.
- [x] 6.4 Verify cleanup, malformed and stale requests, retries, permissions and publication order with synthetic fixtures.
- [x] 6.5 Update operational, design and verification guidance including legacy clients, rollout and rollback.

## Local verification

The fullscreen regression reproduced with photos and videos at 1280 × 850 and 390 × 850. After the fix, the build, unit suite and packaged Chromium suite passed. The browser checks verified viewport bounds and decoded dimensions for both media types and a rotated photo resized to 640 × 320.

The build and lint passed. The unit run passed one Jest test and 58 Node tests. Local synthesis passed for site, API, combined and publisher configurations, including the existing custom authorizer and two restricted S3 read paths. The 17 API tests also passed against the packaged handler after the in-memory mock matched bundled SDK command names with numeric suffixes.

Playwright Chromium passed the [packaged shell checks](../../../../docs/local-verification.md#navigation-dates-and-original-downloads), including offline reload, clipping and cross-origin download events. All data was synthetic. No deployment or live migration ran. Follow the [owner approval, rollout and rollback instructions](../../../../docs/operations.md#roll-out-or-reverse-download-support).

The release update passed lint, compilation, one Jest test and 61 Node tests. Packaged Chromium passed at 1280 and 390 pixels, including failed installation, an idle tab, an offline tab returning online and a draft held through a delayed save. Stack checks passed for site, API, combined and publisher configurations with one staged release. The read-only production template diff showed the deployment handler, provider, roles, policies, log groups and capture and cleanup steps without bucket replacement or lifecycle changes. Cleanup used synthetic S3 fixtures. No live publication or deletion ran. See [release retention and rollback](../../../../docs/operations.md#costs-and-rollback).
