## Why

Reviewers need to inspect details without leaving the edit dialog or losing their place when switching to fullscreen. Both views already load the original photo.

## What Changes

- Zoom smoothly toward the mouse pointer from the fitted view (1×) to 10× and back with the wheel.
- Drag a magnified photo within its edges. Recenter at 1×.
- Preserve magnification and the point at the center of the view across fullscreen transitions and window resizing, within the new bounds.
- Start fresh when opening another item, reopening the viewer or successfully rotating the photo.
- Keep videos, thumbnails, browser zoom, touch gestures and bulk edits unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `gallery-manager` adds mouse inspection in both views and defines the existing uncropped fullscreen fit as the 1× baseline.

## Impact

Only the s3-photo-gallery web client, its browser checks and review documentation change. The shared editor reuses the displayed original. No new requests, dependencies, infrastructure, operating costs, publisher trust changes, API changes or photo-copy work are required.
