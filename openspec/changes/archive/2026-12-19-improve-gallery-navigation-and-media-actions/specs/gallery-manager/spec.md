# Gallery controls during browsing

## ADDED Requirements

### Requirement: Navigation during synchronization

The gallery SHALL honor each enabled page action once during partial and complete synchronization and keep both pagers and page selection aligned with the displayed results.

#### Scenario: Updates interleave with clicks

- **WHEN** at least 80 matches are available at 20 per page and the user moves Next, Next and Previous from position 1 with an index refresh between each action
- **THEN** both pagers show starts 21, 41 and 21 respectively and a final refresh retains 21

#### Scenario: Restoring a deeper position

- **WHEN** a tab restores position 81 while only 40 of 120 matches are loaded at 20 per page
- **THEN** the visible page starts at 21 and selection uses those visible items, then position 81 returns as data arrives unless the user navigates first

#### Scenario: A deliberate move supersedes restoration

- **WHEN** the user moves back to position 1 during that partial restoration and synchronization completes
- **THEN** the gallery stays at 1 and another library retains its own position

#### Scenario: Changed result bounds

- **WHEN** a refresh leaves fewer complete results than the requested page needs
- **THEN** the last valid start applies and Previous still reaches the preceding aligned page

### Requirement: Date picker focus and open-ended ranges

Each toolbar date picker SHALL initially focus its own selected day or, when empty, the other selected day without applying a filter. Only an explicit selection, valid typed edit or clear SHALL change an endpoint.

#### Scenario: From first

- **WHEN** From is 2018-04-12 and the user opens To, browses another month and cancels
- **THEN** focus initially lands on April 12, To stays empty and all dated matches on or after April 12 remain eligible without resetting page or selection

#### Scenario: To first

- **WHEN** To is 2018-04-12 and the user opens From
- **THEN** April 12 is focused while all dated matches on or before that day remain eligible and selecting April 12 explicitly restricts results to that day

#### Scenario: Editing a range

- **WHEN** both dates are set and the user reopens one, clears it and reopens it again
- **THEN** the first opening focuses its own date and the second focuses the remaining date without filling the cleared field

### Requirement: Reachable original download controls

The gallery SHALL offer an accessible Download original icon on capable connections alongside existing thumbnail, editor and fullscreen menu actions for active and trashed photos and videos. The panel SHALL stay within visible bounds.

#### Scenario: Narrow fullscreen display

- **WHEN** the user opens the menu in portrait or short landscape fullscreen and changes orientation
- **THEN** the panel opens inward, all actions remain reachable by touch and keyboard and Escape restores trigger focus without closing the editor

#### Scenario: Unsaved title

- **WHEN** the user downloads from the editor after typing an unsaved title
- **THEN** the current item's saved metadata determines the filename and the draft, selection, history and Trash state remain intact

#### Scenario: Small thumbnails

- **WHEN** the user opens the menu on a small card along a grid edge
- **THEN** each action remains reachable without scrolling the page horizontally

### Requirement: Fullscreen original size and resolution

The fullscreen viewer SHALL use the entire browser viewport to display the current original photo or video at the largest size that preserves its aspect ratio without cropping. Controls and status messages SHALL overlay the media without reserving display space. Once the browser reports the original's dimensions, fullscreen SHALL show them in pixels without requiring a download action.

#### Scenario: Opening a photo from the grid

- **WHEN** the user opens a 4032 × 3024 photo directly in fullscreen in a 1280 × 850 viewport with no status message
- **THEN** the media area spans all 1280 × 850 pixels, the photo fits the full height with equal space on both sides and the viewer shows `Original · 4032 × 3024`

#### Scenario: Expanding a video from the editor

- **WHEN** the user expands a paused 1920 × 1080 video in a portrait window
- **THEN** the video fits the full available width with space above and below, the viewer shows `Original · 1920 × 1080` and playback stays paused at the same position

#### Scenario: Resizing a rotated original

- **WHEN** the user turns a photo by a quarter turn and changes the fullscreen window from portrait to landscape
- **THEN** the whole rotated photo remains centered and fits the new viewport, the reported source dimensions stay unchanged and the controls remain reachable

#### Scenario: Original unavailable after navigation

- **WHEN** the user navigates from a loaded original to an item whose original cannot be displayed
- **THEN** the viewer reports unavailable media, clears the previous item's dimensions and keeps navigation available
