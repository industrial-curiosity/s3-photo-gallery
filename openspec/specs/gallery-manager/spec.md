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
