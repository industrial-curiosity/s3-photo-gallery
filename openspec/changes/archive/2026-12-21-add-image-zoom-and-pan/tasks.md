## 1. Photo interaction

- [x] 1.1 In `static-website/manager-editor.mjs`, initialize per-dialog photo state after load and calculate fitted bounds for each quarter turn. Keep bulk edits, videos and errors outside the handler.
- [x] 1.2 Raise the shared wheel zoom limit to 10× for both media types. Preserve pointer anchoring, pan bounds, rotation and stationary controls. Coordinate this single edit with the video change.
- [x] 1.3 Add primary mouse drag with pointer capture, cursor feedback and native drag suppression. Handle release outside the frame, cancellation and capture loss.
- [x] 1.4 Preserve zoom and intended center through both fullscreen transitions and frame resizing. Reset on successful rotation, clean up on close or load failure and preserve state when navigation is canceled.

## 2. Browser coverage

- [x] 2.1 Extend `tools/browser-check.mjs` with a marked synthetic photo. Verify cursor anchoring, zoom past 6×, the 1× and 10× limits, repeated input at the cap, zooming back out, dialog scroll isolation, centering and unchanged resolution in both views.
- [x] 2.2 Exercise drag bounds in landscape, portrait and rotated photos, including an axis that fits. Check release outside, cancellation, rotation success and failure.
- [x] 2.3 Track a visible detail through editor and direct fullscreen entry, mode changes in both directions and resize round trips with temporary clamping. Assert no additional original request.
- [x] 2.4 Cover Library and Trash, draft cancellation, navigation, close and reopen, failed originals and library switches. Verify controls, selection, modified wheel, touch, thumbnails and video playback remain independent.

## 3. Documentation

- [x] 3.1 Document gestures, limits, preservation and resets in Review and edit media in `docs/operations.md`.
- [x] 3.2 Record fitted versus magnified behavior in `docs/gallery-design.md` and browser coverage in `docs/local-verification.md`.

## 4. Verification

- [x] 4.1 Run `npm run build` and `npm run test` for project compatibility.
- [x] 4.2 Run `npm run test:browser` with local Playwright Chromium and the mock API. Verify the new scenarios alongside existing fullscreen fit, rotation and keyboard checks.
