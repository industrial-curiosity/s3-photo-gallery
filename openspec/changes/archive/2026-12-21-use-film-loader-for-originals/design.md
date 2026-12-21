## Context

The editor and fullscreen viewer share the large-media path in `manager.mjs`. The working copy has a status element and a film animation. The staged version embeds IC paths instead. The working CSS and browser check still substitute the project logo for reduced motion.

## Goals / Non-Goals

Provide feedback from the start of an original request until the photo or first video frame is available. Keep branding, previews, library progress and subsequent playback controls unchanged.

## Decisions

Use the existing `static-website/loader.svg` as the status background in both motion settings. Its mountains scroll left across the film while the hand rocks the film about its grip. Keep the static `icon.svg` in its existing branding locations. Remove the two root IC exports and exclude the obsolete inline animation from the final change.

Keep the “Loading original” status local to the viewer. Request the signed URL through the active library as today. Keep the status through URL acquisition and remove it on image load or video loadeddata. During initial video failure retain the status through the existing single renewal. On terminal failure replace it with the existing error. Reuse viewer disposal to ignore late results after navigation, dismissal or library changes.

The build already versions SVG files with CSS and includes them in the offline shell. Ship them together through the existing release process. Roll back by restoring the previous complete gallery release. Authorization, catalog format, library boundaries and producer responsibilities stay unchanged.

## Risks / Trade-offs

Users requesting reduced motion will still see the film move. Limit movement to pending originals and keep the accessible loading status. Checking only the CSS URL can miss an absent or stationary asset. Verify the packaged SVG and inspect its loop in the browser.
