## Context

The single-item path in `static-website/manager.mjs` creates one inline player and handles playback, signed source renewal and release. The editor toggles fullscreen on the same dialog. In `manager-editor.mjs`, photo inspection currently starts on image load and ends on error or close. Video metadata only updates the resolution. Native controls rotate with the video and the stylesheet reserves space near the rotated control edge.

## Goals / Non-Goals

**Goals** — Inspect moving or paused video at 1× to 10× in both views. Keep controls stationary and preserve the playback session, draft and focal point.

**Non-goals** — New codecs, transcoding, frame capture, persistent zoom preferences, touch zoom, a second player or changes to the media API.

## Decisions

### Share the inspection geometry

Generalize the editor's private photo inspection helper to accept the current media dimensions. Initialize video inspection when metadata provides positive video width and height. Retain the photo load path. Use the existing fitted bounds, quarter-turn handling, pointer anchoring, screen-space drag, capture cleanup and resize observation. Scale and translate the video inside the clipped media frame. Keep controls outside the transform. Track the intended center as fractions of picture dimensions, independent of temporary edge constraints.

One geometry implementation keeps the mouse behavior aligned. It also makes photo regression coverage necessary. Keep player logic out of the photo path. Reuse the existing video instead of copying frames to a canvas or synchronizing a second decoder.

### Distinguish a video click from a pan

Use the shared 10× ceiling for both photos and videos. Apply click recognition only to videos. The current pan handler starts above 1× and treats any movement as a drag. Track an eligible primary mouse press on the visible picture at every zoom, including fit. Exclude controls, overlays, blank margins and modified gestures. Preserve the browser's normal touch and keyboard behavior.

Use 300 ms and 5 CSS pixels as inclusive click limits. Measure elapsed time from press to release and maximum straight-line distance from the press, including the release position. Delay video panning until the distance exceeds 5 pixels. Once crossed, keep the gesture classified as a drag even if it reverses or hits a pan boundary. Above 1× apply the full displacement on crossing, then follow the existing bounded drag behavior. At fit the picture stays still. A long press can still become a pan.

Only a qualifying release over the same picture may toggle the current player. Ensure a single action across the native and gallery control modes. Cancel the matching browser click default when the gallery handles playback or suppresses a non-click gesture. Keep unrelated control clicks intact. Use the same play, pause, replay and rejection handling as the gallery bar. Clear pending gestures on cancellation, premature capture loss, zoom or view changes, rotation, renewal, navigation and teardown. Never carry a release to another item.

### Keep source ownership in the media loader

The existing library authorization and signed original path stays in place. Zoom, pan, resize and fullscreen changes must never assign a source, call play or pause, or restore an old time. Track state per open item and video element, never by catalog ID alone. Successful rotation resets inspection only after the save succeeds.

Handle a recoverable video error separately from a photo error. End any drag and suspend inspection while retaining the desired center and scale. Let the existing loader perform its single renewal and restore playback. On fresh metadata for the same active element, recompute bounds and reactivate one set of handlers. Use the loader's existing terminal failure callback for final cleanup, including failure before metadata. Remove observers, capture, control listeners and timers on close or final failure. Ignore late callbacks for a closed or replaced element. A new item always gets fresh state.

### Playback control policy

Retain native controls at 1× as required by the existing autoplay contract. Enable zoom only over the fitted picture once metadata is available. Reserve the native control edge for playback input, using the existing quarter-turn mapping (bottom, left, top, right at 0°, 90°, 180°, 270°). Leave the native control strip and letterbox margins alone. In very short views cap the protected strip at a fraction of the frame so its center remains available. Keep the same media bounds when switching controls to avoid a jump.

Above 1×, hide native controls on the same player and show one upright gallery bar as a sibling of the transformed video. Keep the bar at the bottom of the frame. Scope the rotated selection and arrow offsets for native controls to the fitted state and reserve clearance for the horizontal bar in the zoomed state. Use compact controls on narrow screens with elapsed time available through the seek slider's accessible value. Restore native controls and clear the transform at 1×. Return focus from a disappearing control to the viewer without scrolling.

Use labeled buttons and range inputs backed by the player's events for play, pause, ended, time, duration and volume changes. Disable seeking until a finite duration and seekable range exist. Keep mute available where volume is system-controlled. A rejected play request leaves Play available. Keep controls visible during pause, focus, scrubbing and interaction. Reveal on pointer movement, tap or keyboard focus and hide on idle playback. Exclude the entire control bar from gallery shortcuts and pointer inspection. Preserve fullscreen Space selection elsewhere.

This approach keeps ordinary playback familiar and limits the new control surface to magnification. It introduces a switch at 1× and browser-specific extras may require zooming back out. Using gallery controls throughout would remove that switch but replace existing native behavior for every video and require revising the autoplay contract and its regression tests.

## Risks / Trade-offs

- **Controls moving with the picture.** Scaling a video with browser controls attached can put the timeline outside the clip. A CSS-only crop would depend on [object-view-box](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/object-view-box), which has limited browser support.
- **Accidental playback changes.** Scope mouse handling to the visible picture. Keep playback controls, the selection checkbox, menu, arrows and title outside the drag target. Ignore modified wheel gestures. Suppress the click generated by a completed pan without swallowing the next intentional control activation.
- **Playback regressions.** Use the local 320 × 180 video with audio for sound checks and the 65-second 32 × 24 video for time and seek checks. Verify both running and paused states. A changing frame alone does not establish that the player kept its identity or audio settings.

## Migration Plan

Use the implemented photo change as the baseline. Archive `add-image-zoom-and-pan` before archiving this change so the older fullscreen requirement cannot overwrite video zoom. Its photo-specific input isolation still applies. Verify the combined gallery-manager spec after both archives.

Publish through the existing static client release process after approval. Roll back by publishing the prior client through that process. Both releases can use the same catalog and API without data migration, producer handover or new permissions.
