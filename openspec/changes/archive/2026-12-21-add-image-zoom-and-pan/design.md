## Context

The single-item path in `manager.mjs` passes the original media loader into `edit` in `manager-editor.mjs`. Fullscreen toggles a class on the same dialog. Navigation closes it and opens a new one. The bulk editor has no media stage. In `manager.css`, the image element fills the frame while its visible content fits inside it. Quarter turns swap the element dimensions.

## Goals / Non-Goals

**Goals** — Inspect a loaded photo with the mouse in Library and Trash. Keep the same subject in view when changing modes and preserve draft, selection and keyboard behavior.

**Non-goals** — Video zoom, touch or pinch controls, image edits, persistence, changes to original delivery and grid interactions.

## Decisions

### Keep state with the open photo

Attach one interaction handler in the single-item editor to the loaded photo. Use the existing media container as the clipping boundary. Apply screen-space translation and uniform scale to the image while retaining its centered CSS rotation. This keeps overlays stationary and avoids a second viewer, another download or a stored preference. Leave original authorization, errors and resolution reporting with the existing loader.

### Measure the visible photo

Work in CSS pixels. Swap decoded width and height for quarter turns. Multiply both by the smaller of the frame-to-photo width and height ratios to obtain the 1× dimensions. The full element box includes letterboxing, so using it for bounds would let users drag empty space into view.

For each axis, multiply the fitted length by zoom to obtain length L. Limit displacement from center to ±max(0, (L − frame length) / 2). Use a centered origin. For a pointer coordinate p relative to frame center and current displacement d, the new displacement is p − (p − d) × new zoom / old zoom, clamped to those limits. At 1× both offsets are zero.

Store the intended center as a fraction of each displayed photo dimension (0.5 − d / L) after user input. Recompute fitted dimensions on frame resize, including both fullscreen transitions. Derive offsets from the saved fractions and clamp for display without overwriting the desired center. This lets a round trip restore a detail even if one axis temporarily fits. Ignore zero-sized layouts. Reset on successful rotation so the rotated photo starts centered and fully visible.

### Scope input and cleanup

Handle plain vertical wheel input over the visible photo with a non-passive listener. Normalize wheel units and use a continuous multiplicative scale bounded to 1–10. Consume matching input even at limits to prevent dialog scroll. Leave modified gestures and input over controls alone.

Above 1×, suppress native photo dragging and capture the primary mouse pointer during a pan. Follow screen movement, with grab and grabbing cursors. End on release, cancellation, capture loss or view change. Clear interaction state and disconnect resize observation on close or failed media. Keep the existing draft guard in charge of navigation.

## Risks / Trade-offs

- Near an edge, exact pointer anchoring may expose blank space. Prefer the nearest valid position and retain the desired center through layout changes.
- Magnification can reveal source pixels. Keep the reported original resolution unchanged and reuse the decoded photo.
- Rotation resets inspection. A failed rotation leaves the previous view intact.

## Migration Plan

Ship through the existing static site release process after local checks. Roll back by publishing the prior client code through the same process. No catalog migration, API deployment, permission changes or producer handover are needed.
