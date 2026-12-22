# gallery-manager Specification

## Purpose
Define how users browse, filter, select and edit media, review duplicates and recover from conflicting changes.
## Requirements
### Requirement: Responsive browsing

The gallery SHALL provide automatic filters, multi-field sorting, automatic full-row pages capped at 40, 160 or 640, top and bottom controls, numeric jumps, sliders and per-tab library view restoration.

#### Scenario: The final page shifts after removing a visible item

- **WHEN** the final page shifts after removing a visible item
- **THEN** the view fills available rows by overlap and preserves the scroll anchor

### Requirement: Review groups

The gallery SHALL support numbered album ordering, text and label filters, and known encoded payload duplicate groups across distinct assets.

#### Scenario: A filter or Trash leaves one visible member of a duplicate group

- **WHEN** a filter or Trash leaves one visible member of a duplicate group
- **THEN** that group disappears before pagination and the last empty album selection resets

### Requirement: Editor

The gallery SHALL support title, multiline description, reversible date editor, category and tag suggestions, immediate quarter turns, fullscreen and keyboard navigation.

#### Scenario: Navigation, dismissal or Escape would abandon edits

- **WHEN** navigation, dismissal or Escape would abandon edits
- **THEN** the editor offers save, discard or continued editing and preserves input shortcuts and original bytes

### Requirement: Independent Trash

The gallery SHALL support reversible single and bulk gallery Trash and Restore without changing migration state.

#### Scenario: A locally trashed asset is restored in the gallery

- **WHEN** a locally trashed asset is restored in the gallery
- **THEN** the migration workspace stays trashed and both original and derivatives remain intact

### Requirement: Idempotent bulk edits

The gallery SHALL support per-item label changes, Trash and Restore across the frozen selection in sequential manifests of at most 640 targets, with cumulative progress, per-item retries and grouped conditional undo and redo for up to 1,280 submitted items.

#### Scenario: A committed batch is replayed after another writer changes a title

- **WHEN** a committed batch is replayed after another writer changes a title
- **THEN** the API returns existing receipts without a new mutation, history entry or sequence increment and preserves the later title

#### Scenario: Saving 1,280 selected items

- **WHEN** the user applies labels to 1,280 selected items and some fail or already match
- **THEN** progress updates after each response with processed, total, saved, unchanged and failed counts, completed items leave selection and one conditional Undo and Redo covers only confirmed changes across manifests

#### Scenario: Canceling a large action

- **WHEN** 1,281 items are selected for editing, Trash or Restore
- **THEN** a visible warning and confirmation identify the action and count, explain that it cannot be undone and will clear both history stacks, and cancellation preserves selection, history and all records

#### Scenario: Confirming a large action

- **WHEN** the user confirms an oversized action
- **THEN** the first successful mutation clears both stacks even on partial success, no undo entry is created and an entirely rejected or unchanged action preserves history

#### Scenario: Losing a response after a manifest boundary

- **WHEN** a cached library reconnects or reloads after a later manifest committed but its response was lost
- **THEN** recovery resumes the unresolved offset with the original IDs, counts each outcome once, retains earlier results and reconciles the originating selection without repeating a mutation

#### Scenario: Rejecting a stale manifest

- **WHEN** an expected revision fails admission after a successful manifest
- **THEN** earlier successes stand, rejected and unattempted items remain distinguishable and selected where eligible, and retry requires review of refreshed data

#### Scenario: Protecting recovery state

- **WHEN** a different library or generation opens or another tab resumes the same action
- **THEN** only the original connector, catalog and generation can deliver it, another tab never adopts its selection or undo history and Forget removes recoverable local work

#### Scenario: Storage is unavailable

- **WHEN** a cached action cannot be recorded before submission
- **THEN** no mutation is sent and the user sees how to retry, while users who explicitly disabled caching receive a warning before relying on memory-only recovery

### Requirement: Conflict resolution

The gallery SHALL preserve drafts and require explicit resolution of overlapping concurrent edits.

#### Scenario: A newer revision wins during conflict resolution

- **WHEN** a newer revision wins during conflict resolution
- **THEN** the attempted overwrite fails and the user can review the new differences

### Requirement: Page size and missing labels

The gallery SHALL offer Auto, 20, 50 and 100 items per page in synchronized controls above and below the grid and independent Untagged and Uncategorized filters.

#### Scenario: Changing the page size

- **WHEN** the user changes either page-size control while scrolled into a page
- **THEN** the first visible item stays in view, fixed counts are independent of column count, selections survive and the tab remembers the library's choice

#### Scenario: Overlapping last page

- **WHEN** the user moves back from the final overlapping page
- **THEN** Previous returns to the preceding aligned page

#### Scenario: Missing labels and literal names

- **WHEN** the user combines missing-label filters with existing filters
- **THEN** only matching items without the specified labels remain, independent of literal labels named Untagged or Uncategorized

### Requirement: Local duplicate links

The gallery SHALL let users link 2–640 active items across pages, unlink selected pairs, undo and redo links, and review connected groups alongside automatic matches without changing cloud records.

#### Scenario: Linking and unlinking a group

- **WHEN** the user marks selected items as duplicates and later unlinks a fully linked subset
- **THEN** every original pair was linked, only links inside the subset are removed and outside links and payload matches survive

#### Scenario: Filtering a bridge

- **WHEN** filters or Trash hide a member joining two groups
- **THEN** only visible links and known matching hashes connect results, hashless linked items qualify, singletons disappear and stable groups are counted before pagination

#### Scenario: Reopening and forgetting

- **WHEN** caching is enabled and the user reopens the same connector and catalog generation
- **THEN** browser-local links participate before restoring the Duplicates page, stale writes cannot overwrite newer links and forgetting the connection clears its links

#### Scenario: Caching is disabled

- **WHEN** the user closes an uncached library
- **THEN** its manual links expire with that session

### Requirement: Media type and video length

The gallery SHALL expose All media, Images and Videos in the main toolbar and center known video lengths at the bottom of thumbnails.

#### Scenario: Restricting the current results

- **WHEN** the user chooses Images or Videos with other filters active
- **THEN** only matching items of that type appear, the per-library choice survives reload and All media removes only the type restriction

#### Scenario: Browsing mixed media

- **WHEN** the grid shows images and videos
- **THEN** only videos with known length show a centered M:SS or H:MM:SS label near the bottom, clear of the controls at every thumbnail size

### Requirement: Media actions

The gallery SHALL place fullscreen at the top right and the accessible three-dot menu at the bottom right of thumbnails. The single-item editor SHALL place its menu and fullscreen toggle together at the top right of the preview in both normal and fullscreen modes. Both menus SHALL offer Rotate left, Rotate right and Trash for active items or Restore for trashed items. In fullscreen each control SHALL have a contrasting outline and a separate hit target clear of the media and title overlays.

#### Scenario: Using thumbnail controls

- **WHEN** the user opens the bottom-right menu on a thumbnail
- **THEN** its actions remain reachable within the grid and the top-right icon opens fullscreen independently

#### Scenario: Opening and dismissing the editor menu

- **WHEN** the user opens the editor menu by keyboard or pointer and dismisses it with Escape
- **THEN** the menu closes, focus returns to its trigger and the editor stays open with the current draft intact

#### Scenario: Reviewing an original

- **WHEN** the user rotates the original, expands it, navigates or exits fullscreen
- **THEN** rotation stays centered, the controls remain anchored to the media frame, actions target the current item and drafts retain their existing navigation safeguards without a separate fullscreen text button

#### Scenario: Moving an item with unsaved edits

- **WHEN** the user chooses Trash or Restore with a dirty editor
- **THEN** the editor offers Save, Discard or Continue editing before moving the item, and continuing or a failed save leaves the draft and gallery Trash state unchanged

#### Scenario: Completing or failing a move

- **WHEN** the editor submits Trash or Restore
- **THEN** success closes the editor, updates the filtered grid and supports Undo, while failure keeps the current item open with a visible error and no false success

#### Scenario: Opening actions in fullscreen

- **WHEN** a viewer opens a photo or video directly in fullscreen or expands it from the editor
- **THEN** the three-dot trigger remains visible to the left of Exit fullscreen and opens the current item's actions without leaving fullscreen
- **AND** Download original appears only when the current library supports it

#### Scenario: Resizing the viewer with the menu open

- **WHEN** a user narrows or widens the fullscreen viewer with a long filename and the actions menu open
- **THEN** Close stays in the upper-right corner with Exit fullscreen and Item actions immediately to its left
- **AND** all three controls and the open actions remain visible and operable without horizontal scrolling or covering the filename

### Requirement: Shared and partial labels

The bulk editor SHALL prefill the common category and intersection of tags, show partial tags faded with an accessible mixed state outside the field, and compute independent changes for each selected item.

#### Scenario: Mixed categories and tags

- **WHEN** items with different categories share one tag and only some carry a second tag
- **THEN** the category indicates mixed values, the field contains only the shared tag and a save with the category blank preserves each category

#### Scenario: Preserving partial memberships

- **WHEN** a user edits text, adds tags, or types and deletes a partial tag without toggling it off
- **THEN** each item keeps its original partial memberships, entered tags apply to all and deleting shared tags removes them from all

#### Scenario: Applying a partial tag to the selection

- **WHEN** the user clicks a faded tag once
- **THEN** it becomes solid, appears in the field and applies to all selected items on save

#### Scenario: Turning off a partial tag

- **WHEN** the user clicks the now solid tag again to turn it off
- **THEN** dismissal treats the change as a draft even with unchanged text and saving removes that tag only where present, preserving unrelated labels

#### Scenario: Completing a shared tag

- **WHEN** a user chooses a suggestion while editing an earlier comma-separated tag
- **THEN** only that entry changes, other entries remain intact and escaped commas and backslashes round-trip as literal characters

#### Scenario: Clear, replace and validate

- **WHEN** the user clears a shared category, supplies a new one or changes tags
- **THEN** the editor applies the intended category to all, skips unchanged fields and rows, validates every resulting tag list before sending any write and preserves the draft on validation failure

### Requirement: Selection after editing

The gallery SHALL keep selection independent of single-item drafts, restore valid selected IDs within the same tab and library and clear completed selection actions.

#### Scenario: Collecting items while reviewing

- **WHEN** a user toggles Select item in the editor and saves or discards a single-item draft
- **THEN** the grid reflects the selection immediately, reload restores eligible items and changing filters or sort clears the selection

#### Scenario: Reloading while the index is incomplete

- **WHEN** some saved items are still loading and the user selects another card
- **THEN** the new selection coexists with the saved IDs, bulk actions wait for eligible rows and the completed index drops missing or filtered IDs

#### Scenario: Completing a selection action

- **WHEN** a batch finishes
- **THEN** completed items including unchanged matches leave the selection, failed items remain selected for retry and unrelated selections survive

#### Scenario: Abandoning a batch

- **WHEN** a user cancels a batch or a save is rejected before any item succeeds
- **THEN** the selection remains intact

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

### Requirement: Keyboard and fullscreen review

The gallery SHALL support unmodified horizontal arrows for paging, item navigation in previews and synchronized selection in fullscreen for photos and videos.

#### Scenario: Paging from a selection

- **WHEN** the user toggles Select page or Deselect page and immediately presses Left or Right
- **THEN** focus has been released and the corresponding pager action runs once with the usual overlap and end bounds

#### Scenario: Reviewing fullscreen media

- **WHEN** the user enters fullscreen from a card or editor, navigates with arrows and presses Space or toggles the bottom checkbox
- **THEN** the checkbox follows the displayed item above playback controls, selection toggles once across all views without scrolling, changing playback or losing drafts, and holding Space cannot repeat the toggle

#### Scenario: Using other controls

- **WHEN** an editable field, slider, menu or unrelated dialog owns a key, or a modified shortcut is used
- **THEN** gallery shortcuts leave that interaction intact and never page behind the editor

### Requirement: Filtered selection and return position

The gallery SHALL offer Select all matching items with the exact count for complete multi-page results and freeze their current order and membership. Ordinary individual and page selection SHALL remain limited to 640 items.

#### Scenario: Selecting a large filtered library

- **WHEN** a complete result contains 50,000 matches and the user selects all, excludes a page and individual items and reloads the same tab and library
- **THEN** the ordered selection restores with exclusions, missing or ineligible IDs drop after indexing, new matches stay outside the snapshot and the user can reselect eligible exclusions or clear and capture again

#### Scenario: Avoiding incomplete or oversized manual selection

- **WHEN** indexing is incomplete or an ordinary page addition would exceed 640
- **THEN** select-all waits for completion and an oversized page addition selects no subset and explains how to select all matches

#### Scenario: Restricting duplicate actions

- **WHEN** the filtered selection exceeds 640 items
- **THEN** duplicate linking and unlinking are unavailable while labels and the applicable Trash or Restore action remain available

#### Scenario: Returning after a selection action

- **WHEN** selection begins at position 41, continues on later pages and a selection action removes submitted items from the filtered results
- **THEN** the gallery returns to position 41 or the last valid page start if smaller and retains that anchor for retries

#### Scenario: Keeping the current page

- **WHEN** no submitted item leaves the results or an unrelated refresh occurs
- **THEN** the selection anchor causes no jump and clearing selection or changing filter or sort resets it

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

### Requirement: Navigable library view

The gallery SHALL encode committed search text, library view, album, kind, literal and missing labels, date bounds, ordered sorting, thumbnail size, page size and one-based start in the query string. Back, Forward and reload SHALL restore the controls and results within the unlocked library.

#### Scenario: Default sort and explicit album order

- **WHEN** a view URL omits sort or has no valid sort and the user selects an album
- **THEN** capture date descending applies with undated items last and stable ID ties within existing duplicate grouping
- **AND** choosing Album + number explicitly and clearing the album keeps that explicit sort

#### Scenario: Navigating committed views

- **WHEN** a user types a search, commits it, changes sort, then drags the position slider
- **THEN** three Back actions restore the preceding views in order and Forward replays them without entries for individual keystrokes, slider movements or restoration
- **AND** changing filters or sort clears selection and starts at 1 while paging alone preserves selection

#### Scenario: Deep link during synchronization

- **WHEN** a URL requests start 81 at 20 per page and only 40 of 120 results have arrived
- **THEN** both pagers show 21 through 40 temporarily and return to 81 through 100 on completion unless the user navigates first
- **AND** automatic corrections replace the entry without adding history

#### Scenario: Invalid or conflicting state

- **WHEN** a URL with a negative start, invalid limit and a literal tag named Untagged competes with saved tab filters
- **THEN** start 1 and Auto apply with the literal tag and no inherited filters
- **AND** an initial bare launch can restore the tab's own library view

#### Scenario: Library boundaries

- **WHEN** Back reaches an entry bound to a different library or a locked connector
- **THEN** it cannot unlock the connector, transfer filters or selections across libraries, or discard a draft
- **AND** credentials, signed URLs, selected IDs and edits never enter the query

### Requirement: Searchable album filter

The Album control SHALL be a labelled, keyboard and touch operable editable combobox with a clear action returning to All albums.

#### Scenario: Searching a large list

- **WHEN** the user types a case-insensitive fragment from the middle of an album name
- **THEN** matching labels are offered without changing the grid, selection or URL, and no matches is announced when appropriate
- **AND** arrow keys move the announced active option without paging, Enter or tapping commits its key, and Escape dismisses uncommitted input and restores the prior label

#### Scenario: Clearing and restoring

- **WHEN** the user activates Clear album with keyboard or touch
- **THEN** All albums applies immediately, other filters and sorting persist and Back restores the selected album
- **AND** a restored key survives partial indexing and resets only if absent after completion

### Requirement: Fluid thumbnail widths

The gallery SHALL use available grid width for both columns and Auto pagination. Small SHALL retain a 112 CSS pixel minimum. Medium and Large SHALL scale minimum widths from 140 and 280 on phones to 186 and 384 on desktop, allowing a single card to fit narrower space.

#### Scenario: Resizing a Medium grid

- **WHEN** the grid has 324 CSS pixels of usable content width with 12 pixel gaps on a 390 pixel phone
- **THEN** two 156 pixel cards fit and shrinking usable width below 292 pixels yields one centered card at most 210 pixels wide
- **AND** rotation retains the visible anchor, fixed counts and selection without clipping menus or duration labels

### Requirement: Readable position controls

Both pagers SHALL show a complete positive range and total separately from the labelled jump field and slider, with partial results identified during indexing.

#### Scenario: Overlap and empty results

- **WHEN** the user goes to Last with 83 results at 20 per page
- **THEN** both pagers show “64–83 of 83” and Previous returns to “61–80 of 83”
- **WHEN** a filter returns no matches
- **THEN** both show “0 results” with disabled jumps, sliders and navigation and no reversed or negative range

### Requirement: Permanent deletion controls

The gallery SHALL offer online Delete permanently for individual and selected Trash items and Empty Trash for the whole connected library to authorized users. It SHALL confirm the library, scope, item count, estimated space and irreversible loss across albums before submission.

#### Scenario: Empty Trash under a filter

- **WHEN** three of 25 trashed items are visible and a fourth visible match arrives after confirmation
- **THEN** the confirmation covers all 25, warns about hidden items and excludes the later arrival

#### Scenario: Single or selected deletion

- **WHEN** the user confirms two selected items out of 25
- **THEN** only the two frozen revisions are submitted and neither deletion is undoable

#### Scenario: Cancel or incomplete data

- **WHEN** the user cancels, is offline or requests Empty Trash before the index is complete
- **THEN** no deletion is submitted or queued

#### Scenario: Interrupted cleanup

- **WHEN** a confirmed operation loses connectivity after partial progress
- **THEN** the gallery distinguishes completed, skipped, pending and blocked items and can resume unfinished work without repeating successes
