## 1. Shared viewer behavior

- [x] 1.1 Extend the private inspection helper in `static-website/manager-editor.mjs` to use decoded photo or video dimensions. Attach once per current element after load or usable metadata. Preserve photo behavior and leave previews and bulk editing alone.
- [x] 1.2 Use the shared 10× cap from the photo change for playing and paused video. Distinguish quick primary clicks from drags and holds at every zoom level. Apply the movement tolerance before panning and suppress duplicate native actions without intercepting controls or touch.
- [x] 1.3 Preserve the intended center and scale across fullscreen, resize and canceled navigation. Reset on successful rotation and fresh opens. Suspend on video error, resume after same-item metadata renewal and dispose on terminal failure or close using the existing media loader lifecycle.

## 2. Playback controls

- [x] 2.1 Keep native controls at 1×. Protect their rotated edge from inspection. Above 1× show a single stationary gallery bar outside the video transform without replacing the player or reloading its source.
- [x] 2.2 Bind accessible play or pause, seek, mute and volume controls to actual playback events. Handle unavailable seeking, autoplay denial, replay and system-managed volume.
- [x] 2.3 In `static-website/manager.css` keep selection, navigation, menu and controls reachable at every rotation and narrow size. Implement reveal, idle hiding, keyboard focus transfer and shortcut isolation. Release handlers and timers when leaving inspection.

## 3. Browser coverage

- [x] 3.1 Extend `tools/browser-check.mjs` using the local WebM fixtures. Replace the whole-video wheel exclusion with separate picture and control checks. Retain native playback, photo and thumbnail regressions.
- [x] 3.2 Exercise direct fullscreen and editor entry in Library and Trash. Assert cursor anchoring, zoom past 6×, both limits, repeated input at 10×, stationary controls, drag bounds and cancellation, all quarter turns, resize clamping and restoration in both directions. Count original requests and compare video element identity.
- [x] 3.3 Verify time advances while playing and stays fixed while paused. Exercise actual controls above 1× and after returning to fit, including seeking, sound, denied playback, keyboard, touch reveal, focus and hit targets in narrow portrait and short landscape views.
- [x] 3.4 Exercise successful and failed renewal while zoomed, delayed loads, rotation failure, draft cancellation, navigation, close, lock and library switches. Assert no stale controls, playback or view state.
- [x] 3.5 In both views test quick clicks at 1×, intermediate zoom and 10× with actual mouse input. Verify exactly one playback transition, retained view and sound, replay and denied play recovery. Cover timing and movement boundaries, small jitter, fast and returning drags, clamped edges, holds, cancellation, stale releases and control isolation.

## 4. Documentation and verification

- [x] 4.1 Update Review and edit media in `docs/operations.md` with the shared 10× limit, click-to-toggle and drag behavior. Update the native player description in `docs/gallery-design.md` and automated and device checks in `docs/local-verification.md`.
- [x] 4.2 Run `npm run build` and `npm run test`.
- [x] 4.3 Run `npm run test:browser -- --zoom-only` for both media types and `npm run test:browser` for the complete gallery and video checks in isolated Playwright Chromium.
