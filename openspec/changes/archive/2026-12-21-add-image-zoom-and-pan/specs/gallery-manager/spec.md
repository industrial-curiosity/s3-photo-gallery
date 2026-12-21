## ADDED Requirements

### Requirement: Photo zoom and pan

The single-item editor and fullscreen viewer SHALL let users magnify a loaded photo in Library or Trash from 1× to 10× its fitted dimensions and pan it with the mouse. Inspection SHALL affect only the current view and leave the original, metadata, draft, selection and reported source dimensions unchanged.

#### Scenario: Zooming around a detail

- **WHEN** the user scrolls up over an off-center detail in either view
- **THEN** the photo enlarges smoothly up to 10× with that detail under the pointer wherever the bounds allow
- **AND** further upward scrolling at 10× leaves the image and dialog stationary

#### Scenario: Returning to fit

- **WHEN** the user scrolls down over a panned photo
- **THEN** magnification decreases around the pointer within bounds until the whole photo is centered at 1×
- **AND** further downward scrolling over the photo or dragging at 1× leaves the photo and dialog stationary

#### Scenario: Dragging a zoomed photo

- **WHEN** the user holds the primary mouse button and drags a magnified photo, including a quarter-turned photo
- **THEN** the photo follows the drag in screen coordinates up to each edge, with any dimension that fits kept centered
- **AND** the grab cursor changes to grabbing during the drag and release outside the frame or cancellation ends the drag without starting a native image drag

#### Scenario: Switching views and resizing

- **WHEN** the user pans at 3× and enters fullscreen, exits fullscreen or resizes the window
- **THEN** the photo remains at 3× the new fitted size with the same photo point at the frame center or the closest permitted position
- **AND** returning to the previous frame size without intervening zoom or pan restores the original focal point

#### Scenario: Rotating during inspection

- **WHEN** the user requests rotation while zoomed
- **THEN** success displays the centered rotated photo at 1× and failure preserves the prior zoom and pan

#### Scenario: Navigating with a draft

- **WHEN** the user attempts keyboard or button navigation with unsaved changes while zoomed
- **THEN** the existing draft prompt applies and continuing editing retains the current view
- **AND** completing navigation starts the next photo centered at 1×

#### Scenario: Reopening and recovering

- **WHEN** the viewer closes and a photo opens again, including after an unavailable original or a library switch
- **THEN** the loaded photo starts centered at 1× without inheriting zoom, drag state or offsets from any previous item or library

#### Scenario: Other controls and gestures

- **WHEN** the user interacts with overlay controls, editor fields, thumbnails, videos or unavailable media, or uses browser zoom or touch gestures
- **THEN** photo zoom and pan do not intercept those interactions
- **AND** fullscreen selection, menus, navigation and close controls remain reachable while zoomed

## MODIFIED Requirements

### Requirement: Fullscreen original size and resolution

The fullscreen viewer SHALL use the entire browser viewport. At 1× it SHALL fit the whole original at the largest size that preserves its aspect ratio without cropping. Videos SHALL retain this fit. Zoomed photos SHALL be clipped to the viewport. Controls and status messages SHALL overlay the media without reserving display space. Once the browser reports the original's dimensions, fullscreen SHALL show them in pixels without requiring a download action.

#### Scenario: Opening a photo from the grid

- **WHEN** the user opens a 4032 × 3024 photo directly in fullscreen in a 1280 × 850 viewport with no status message
- **THEN** the media area spans all 1280 × 850 pixels, the photo fits the full height with equal space on both sides and the viewer shows `Original · 4032 × 3024`

#### Scenario: Expanding a video from the editor

- **WHEN** the user expands a paused 1920 × 1080 video in a portrait window
- **THEN** the video fits the full available width with space above and below, the viewer shows `Original · 1920 × 1080` and playback stays paused at the same position

#### Scenario: Resizing a rotated original

- **WHEN** the user turns a photo by a quarter turn and changes the fullscreen window at 1× from portrait to landscape
- **THEN** the whole rotated photo remains centered and fits the new viewport, the reported source dimensions stay unchanged and the controls remain reachable

#### Scenario: Original unavailable after navigation

- **WHEN** the user navigates from a loaded original to an item whose original cannot be displayed
- **THEN** the viewer reports unavailable media, clears the previous item's dimensions and keeps navigation available
