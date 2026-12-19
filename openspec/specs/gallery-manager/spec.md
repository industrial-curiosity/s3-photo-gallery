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

The gallery SHALL support up to 640 selected items across pages with per-item label changes, progress, per-item retries and grouped conditional undo and redo.

#### Scenario: A committed batch is replayed after another writer changes a title

- **WHEN** a committed batch is replayed after another writer changes a title
- **THEN** the API returns existing receipts without a new mutation, history entry or sequence increment and preserves the later title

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

The gallery SHALL place fullscreen at the top right and the accessible three-dot menu at the bottom right of thumbnails. The single-item editor SHALL retain its top-right menu and bottom-right fullscreen control above video playback controls. Both menus SHALL offer Rotate left, Rotate right and Trash for active items or Restore for trashed items.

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
