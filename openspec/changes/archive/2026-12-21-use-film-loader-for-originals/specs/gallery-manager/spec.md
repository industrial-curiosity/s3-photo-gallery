## ADDED Requirements

### Requirement: Animated loading feedback for originals

The gallery SHALL show the animated film from `loader.svg` and expose a “Loading original” status while an original opens in the editor or fullscreen. The static project logo SHALL remain reserved for branding.

#### Scenario: Original photo opens

- **WHEN** the viewer requests an original photo
- **THEN** the mountains scroll left and wrap as the hand gently tilts the film
- **AND** the status remains through URL preparation and disappears when the image loads

#### Scenario: Video opens with reduced motion enabled

- **WHEN** a user who prefers reduced motion opens an original video
- **THEN** the same animated film appears until the first frame is available
- **AND** metadata alone does not dismiss it

#### Scenario: Initial request fails

- **WHEN** the original is unavailable or an initial video load fails after the allowed URL renewal
- **THEN** “Original unavailable” replaces the spinner
- **AND** reopening the original starts a fresh loading state

#### Scenario: Pending view is discarded

- **WHEN** the user closes the viewer, changes items or switches libraries before loading completes
- **THEN** the old status disappears and late results cannot affect the next view
