# Gallery browsing and playback

## MODIFIED Requirements

### Requirement: Video autoplay during review

The gallery SHALL attempt inline playback using native controls and the saved sound setting (enabled by default) when a video opens in the single-item edit dialog or fullscreen, including navigation to a different video. Grid cards and duration probes SHALL never autoplay.

#### Scenario: Opening a video

- **WHEN** a user opens a playable video from a thumbnail in the edit dialog or directly in fullscreen and the browser permits playback
- **THEN** playback starts with the configured sound state without another gesture and the user can mute, unmute, pause, resume and seek

#### Scenario: Changing views on the same video

- **WHEN** the user enters or leaves fullscreen while watching a video or after pausing it
- **THEN** playback continues from the current position or stays paused as appropriate, retaining volume and mute settings without restarting

#### Scenario: Navigating or leaving during playback or loading

- **WHEN** the user navigates to another item, closes the viewer, locks or switches libraries
- **THEN** the previous video stops and cannot start late, and any newly opened video independently attempts autoplay using the saved preference in the active view

#### Scenario: Browser denies automatic playback

- **WHEN** the browser blocks autoplay for an otherwise playable video
- **THEN** the video stays available with a manual Play control, without an unavailable-media error, repeated autoplay attempts or loss of the draft

#### Scenario: Renewing a playback URL

- **WHEN** a signed video URL is successfully renewed for the same item
- **THEN** the viewer restores position and sound settings, attempts to resume only previously playing media and respects a manual pause


#### Scenario: Revealing fullscreen controls

- **WHEN** the user moves the pointer or taps the video in fullscreen
- **THEN** playback, timeline and sound controls appear, remain usable during interaction and hide after inactivity during playback without moving the media or obscuring selection

#### Scenario: Manual playback after denial

- **WHEN** audible autoplay is blocked in either view
- **THEN** the user can start playback with sound using Play and the saved preference stays enabled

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

#### Scenario: Updating between press and release

- **WHEN** either pager receives a press on an enabled action and a routine recovery check, partial update or completion occurs before release while the action remains valid
- **THEN** the action stays under the pointer, runs once and both pagers and Select page reflect the destination even after another result arrives

#### Scenario: Preserving visible media

- **WHEN** a background update leaves visible previews unchanged but adds matches elsewhere or updates a caption
- **THEN** loaded images stay visible without a loading flash, scroll and focus are retained and the caption and count reflect current data

#### Scenario: Replacing a preview

- **WHEN** one visible preview changes and its replacement fails
- **THEN** only that preview reports failure, other cards stay usable and a later successful refresh can display the replacement

## ADDED Requirements

### Requirement: Additive grid selection

The grid SHALL support individual Ctrl or Command toggles and additive inclusive Shift ranges on thumbnails, captions and checkboxes in the current filtered and sorted result order for photos and videos.

#### Scenario: Individual gestures

- **WHEN** a user Ctrl-clicks or Command-clicks a card's thumbnail or caption twice
- **THEN** the item is added and removed once each without opening the editor or affecting other selections, plain activation still opens the editor and ordinary checkboxes still toggle

#### Scenario: Crossing pages in either direction

- **WHEN** item 2 is selected, the user checks item 25 and Shift-clicks item 18, then Ctrl/Cmd+Shift-clicks item 27
- **THEN** item 2 and items 18 through 27 are selected exactly once, the range start stays at 25 and the bulk action return position remains unchanged

#### Scenario: Results reorder during loading

- **WHEN** results reorder before Shift-click
- **THEN** the range starts from the last individually selected item's current position and includes only matches known at activation, with later arrivals excluded

#### Scenario: Starting without a valid range start

- **WHEN** Shift-click occurs without a selected starting item in the displayed results, including after clear, filter or sort changes, reload or library switch
- **THEN** it selects just the target in addition to any retained selections and establishes a new starting item

#### Scenario: Range exceeds selection boundaries

- **WHEN** adding a range would exceed 640 distinct manually selected items or include IDs outside a frozen all-matches set
- **THEN** the gallery explains the existing constraint and preserves the previous selection and starting item so a smaller valid range can be retried

### Requirement: Responsive gallery layout

The gallery SHALL keep usable gutters on both sides and fit filters, selection actions, both pagers and all grid columns within the available width. Controls SHALL stay clear of the page and grid scrollbars independently, whether the browser reserves space for them or draws them over content.

#### Scenario: Resizing with active filters and a selection

- **WHEN** a user resizes the gallery through 320, 390, 476, 640, 641, 768, 1024 and 1280 CSS pixels with long filenames, active filters, selected items and a visible page scrollbar
- **THEN** search, Filters & sort, selection actions and both pagers wrap without clipping or overlap, including the position slider, thumbnail size and Per page controls
- **AND** the space between controls and cards stays compact and neither the page nor the grid requires horizontal scrolling

#### Scenario: The visible window is narrower than the layout

- **WHEN** the user zooms in, widens the window or pans horizontally while browsing
- **THEN** the filters, both pagers and grid fit between the visible left and right edges and remain aligned with the header

#### Scenario: Scrolling the grid inside a scrolling page

- **WHEN** the page and grid both scroll vertically and a 16 CSS pixel scrollbar appears at each right edge, either in reserved space or as an overlay
- **THEN** page controls end at least 6 CSS pixels before the page scrollbar and the rightmost card’s fullscreen and item actions end at least 6 CSS pixels before the grid scrollbar
- **AND** the user can activate both card actions while the scrollbar is visible

#### Scenario: Entering and leaving fullscreen from a scrolling gallery

- **WHEN** a user opens a photo or video in fullscreen from a gallery with a visible page scrollbar
- **THEN** the viewer spans the full viewport, including the width previously occupied by the scrollbar, and the background page stays still
- **AND** leaving fullscreen restores normal gallery scrolling and clearance around the controls
