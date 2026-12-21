**Approved control policy.** Keep native playback at 1× and use fixed gallery controls only while magnified. Browser-specific extras such as playback speed and picture-in-picture may require returning to 1×.

## Why

People reviewing videos need to inspect a moving or paused detail just as they can with a photo. Enlarging the entire player would move the playback controls out of reach.

## What Changes

- Support wheel zoom from the fitted 1× view to 10× and primary mouse drag in the single-item editor and gallery fullscreen, in Library and Trash.
- A quick primary mouse click on the video picture toggles playback once at any zoom, including 1×. Dragging or holding leaves playback unchanged.
- Keep playback controls fixed and usable. Preserve playback, sound, zoom and the point under review across view changes and resizing.
- Keep the same video through inspection and preserve its view during successful playback URL renewal. Reset the view after successful rotation and when opening a new item.
- Leave photos, grid previews, bulk actions, browser zoom, touch magnification and original files unchanged. Browser or operating system fullscreen outside the gallery is out of scope.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `gallery-manager` extends fitted video playback with bounded zoom, panning and stationary playback controls.

## Impact

This change affects the s3-photo-gallery editor, media styling, browser tests and review documentation. It builds on the shared photo viewer in `add-image-zoom-and-pan`. Archive the photo change first because both update the fullscreen sizing requirement.

The existing player uses the current signed source. Inspection adds no media requests, API changes, infrastructure, dependencies, service costs or publisher trust changes. Normal streaming, seeking and renewal still use the existing transfer path. No photo-copy work or migration is required.
