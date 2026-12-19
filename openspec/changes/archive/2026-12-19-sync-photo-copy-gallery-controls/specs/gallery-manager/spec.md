# Gallery review and bulk actions

## MODIFIED Requirements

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

### Requirement: Media actions

The gallery SHALL place fullscreen at the top right and the accessible three-dot menu at the bottom right of thumbnails. The single-item editor SHALL place its menu and fullscreen toggle together at the top right of the preview in both normal and fullscreen modes. Both menus SHALL offer Rotate left, Rotate right and Trash for active items or Restore for trashed items.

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


## ADDED Requirements

### Requirement: Video autoplay during review

The gallery SHALL attempt muted inline playback with native controls when a video opens in the single-item edit dialog or fullscreen, including navigation to a different video. Grid cards and duration probes SHALL never autoplay.

#### Scenario: Opening a video

- **WHEN** a user opens a playable video from a thumbnail in the edit dialog or directly in fullscreen and the browser permits playback
- **THEN** playback starts muted without another gesture and the user can unmute, pause, resume and seek

#### Scenario: Changing views on the same video

- **WHEN** the user enters or leaves fullscreen while watching a video or after pausing it
- **THEN** playback continues from the current position or stays paused as appropriate, retaining volume and mute settings without restarting

#### Scenario: Navigating or leaving during playback or loading

- **WHEN** the user navigates to another item, closes the viewer, locks or switches libraries
- **THEN** the previous video stops and cannot start late, and any newly opened video independently attempts muted autoplay in the active view

#### Scenario: Browser denies automatic playback

- **WHEN** the browser blocks autoplay for an otherwise playable video
- **THEN** the video stays available with a manual Play control, without an unavailable-media error, repeated autoplay attempts or loss of the draft

#### Scenario: Renewing a playback URL

- **WHEN** a signed video URL is successfully renewed for the same item
- **THEN** the viewer restores position and sound settings, attempts to resume only previously playing media and respects a manual pause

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
