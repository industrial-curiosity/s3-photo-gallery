## Why

Opening a large original can take long enough that a viewer needs feedback until the first image appears. The animated film signals loading while the static logo identifies the gallery.

## What Changes

- Use the existing animated `loader.svg` for original photos and videos in both viewer sizes, including when reduced motion is enabled.
- Keep `icon.svg` for branding. Leave thumbnail loading, library loading and playback buffering unchanged.
- Remove the superseded IC spinner and the two root IC exports. Preserve publisher branding.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `gallery-manager` gains a visible loading state for originals through first display, failure or cancellation.

## Impact

Only this repository’s gallery client, browser checks and static release assets change. The existing build packages SVG files. No new infrastructure, dependencies, operating costs, API changes, publisher trust changes or photo-copy work are required.
