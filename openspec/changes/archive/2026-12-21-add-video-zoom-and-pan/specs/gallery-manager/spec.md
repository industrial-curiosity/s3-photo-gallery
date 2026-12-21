## ADDED Requirements

### Requirement: Video zoom and pan

The gallery SHALL support mouse inspection of a playable video in Library and Trash in both the single-item editor and gallery fullscreen. Zoom SHALL be relative to the fitted, rotated picture. Inspection SHALL preserve the original file, reported source dimensions, selection and editor draft.

#### Scenario: Inspecting a moving detail

- **WHEN** a reviewer scrolls up over the visible video picture while it plays
- **THEN** the picture enlarges smoothly toward the pointer up to 10× and the same video continues playing with its sound settings intact
- **AND** additional upward scrolling at 10× moves neither the picture nor the dialog

#### Scenario: Returning to fit while paused

- **WHEN** a reviewer pauses a magnified video and scrolls down over the picture
- **THEN** zoom decreases around the pointer within bounds to a fully visible centered 1× picture without changing the paused time
- **AND** further downward scrolling over the picture and dragging at 1× cannot displace it

#### Scenario: Panning a magnified frame

- **WHEN** a reviewer drags with the primary mouse button above 1×, including after a quarter turn
- **THEN** the picture follows screen movement to its edges, keeping any fitting axis centered, without toggling play, seeking or starting a native drag
- **AND** a grab cursor indicates panning is available, changes to grabbing while dragging and returns on release outside the frame, cancellation or loss of capture

#### Scenario: Switching views and resizing

- **WHEN** a reviewer pans at 3× and switches between the editor and fullscreen in either direction or resizes the window
- **THEN** the same player retains 3× relative to the new fit and keeps the same point centered as closely as bounds allow without restarting, seeking or requesting a new source
- **AND** restoring the original frame without intervening inspection restores the intended center even after temporary clamping

#### Scenario: Rotation and guarded navigation

- **WHEN** a reviewer rotates a zoomed video
- **THEN** successful rotation returns it to centered 1× without restarting playback and failed rotation leaves the view intact
- **AND** canceling navigation to continue editing preserves the draft, zoom and pan

#### Scenario: Renewing or losing the source

- **WHEN** the current video's signed source expires during inspection
- **THEN** a successful renewal restores zoom and the intended center along with existing playback position, sound and play or pause intent
- **AND** failed renewal clears stale controls and dimensions, reports unavailable media and keeps navigation available

#### Scenario: Leaving the viewer

- **WHEN** the reviewer navigates away, closes the dialog, locks the library or switches libraries during loading, dragging, playback or renewal
- **THEN** late events cannot restart or affect another item and each newly opened photo or video starts centered at 1× even for matching item identifiers

#### Scenario: Unrelated input

- **WHEN** the reviewer uses browser zoom, modified scrolling, touch gestures, editor fields, gallery controls, thumbnails, blank margins or unavailable media
- **THEN** video inspection does not consume those gestures or change the view

### Requirement: Quick video click toggles playback

In the editor and gallery fullscreen, the gallery SHALL toggle playback exactly once on a quick primary mouse click on the visible video picture at any zoom from 1× through 10×. A click SHALL require release on the same picture within 300 ms and movement no farther than 5 CSS pixels from the press at any point. The gesture SHALL preserve zoom, pan, sound settings, selection and draft.

#### Scenario: Pausing and resuming on the picture

- **WHEN** a reviewer quickly clicks a playing video at 1×, at intermediate zoom or at 10×
- **THEN** playback pauses once at the current position, including when the playback bar was hidden
- **AND** another quick click resumes once from that position without reloading the video

#### Scenario: Slight movement during a click

- **WHEN** the reviewer releases on the picture after exactly 300 ms having moved at most 5 CSS pixels from the press
- **THEN** playback toggles once without panning the picture

#### Scenario: Fast drag or long press

- **WHEN** movement exceeds 5 CSS pixels even briefly, including a fast drag that returns to its starting point or meets a pan limit
- **THEN** playback does not toggle, the picture pans only above 1× and returning to the press point cannot turn the drag into a click
- **AND** holding longer than 300 ms without dragging also leaves playback unchanged

#### Scenario: Interrupted gesture

- **WHEN** a press ends outside the picture, is canceled, loses capture before release or is interrupted by zoom, a view change, rotation, renewal, navigation or closing the viewer
- **THEN** the release cannot toggle playback on the current item or any subsequent item
- **AND** the next deliberate click works normally

#### Scenario: Independent controls and gestures

- **WHEN** the reviewer uses native or gallery controls, clicks a blank margin or overlay, uses a secondary or modified click, taps the screen or clicks a photo
- **THEN** the video picture shortcut does not run and each control or gesture retains its own behavior

#### Scenario: Replay and playback denial

- **WHEN** the reviewer quickly clicks an ended video
- **THEN** playback restarts from the beginning if permitted
- **AND** if a play request is denied the video stays paused with Play available for a deliberate retry and no automatic retry

### Requirement: Playback controls during video inspection

The gallery SHALL use native controls at 1× and a fixed gallery bar above 1×. While magnified the gallery SHALL keep play or pause, timeline, mute and supported volume controls stationary, accessible and independent of picture magnification and pan. The controls SHALL reflect the actual player state.

#### Scenario: Crossing the zoom threshold

- **WHEN** the reviewer zooms in from 1× and returns to fit
- **THEN** the native controls give way to a single gallery bar and return at 1× without replacing the player, changing playback intent or leaving duplicate controls
- **AND** wheel input on playback controls does not zoom the video

#### Scenario: Operating playback while magnified

- **WHEN** the reviewer pauses, seeks, resumes, mutes or adjusts volume at 10× in either view
- **THEN** the requested action takes effect on the same video without changing zoom, moving the picture, navigating or changing selection
- **AND** after returning to 1× the player retains the resulting playback position and sound settings

#### Scenario: Using controls in a narrow or rotated view

- **WHEN** the user magnifies a rotated video in a narrow editor or short landscape fullscreen window
- **THEN** playback controls remain upright, usable and clear of navigation, selection and item actions even at pan limits

#### Scenario: Using keyboard and pointer controls

- **WHEN** a playback button or slider has focus
- **THEN** its relevant keys operate that control without invoking gallery shortcuts
- **AND** away from controls the existing arrow navigation and fullscreen Space selection continue to work

#### Scenario: Revealing controls

- **WHEN** the reviewer moves the mouse, taps the magnified video or focuses a playback control
- **THEN** the controls appear without shifting the picture and stay visible during focus or interaction and while paused
- **AND** they hide after inactivity during playback without moving the selection checkbox

## MODIFIED Requirements

### Requirement: Fullscreen original size and resolution

The fullscreen viewer SHALL use the entire browser viewport. At 1× it SHALL fit the whole original at the largest size that preserves its aspect ratio without cropping. Zoomed photos and videos SHALL be clipped to the viewport. Controls and status messages SHALL overlay the media without reserving display space. Once the browser reports the original's dimensions, fullscreen SHALL show them in pixels without requiring a download action.

#### Scenario: Opening a photo from the grid

- **WHEN** the user opens a 4032 × 3024 photo directly in fullscreen in a 1280 × 850 viewport with no status message
- **THEN** the media area spans all 1280 × 850 pixels, the photo fits the full height with equal space on both sides and the viewer shows `Original · 4032 × 3024`

#### Scenario: Expanding a video from the editor

- **WHEN** the user expands a paused 1920 × 1080 video at 1× in a portrait window
- **THEN** the video fits the full available width with space above and below, the viewer shows `Original · 1920 × 1080` and playback stays paused at the same position

#### Scenario: Resizing a rotated original

- **WHEN** the user turns a photo by a quarter turn and changes the fullscreen window at 1× from portrait to landscape
- **THEN** the whole rotated photo remains centered and fits the new viewport, the reported source dimensions stay unchanged and the controls remain reachable

#### Scenario: Original unavailable after navigation

- **WHEN** the user navigates from a loaded original to an item whose original cannot be displayed
- **THEN** the viewer reports unavailable media, clears the previous item's dimensions and keeps navigation available
