# Gallery manager

## ADDED Requirements

### Requirement: Responsive browsing

The gallery SHALL provide automatic filters, multi-field sorting, full-row pages capped at 40, 160 or 640, top and bottom controls, numeric jumps, sliders and per-tab library view restoration.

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

The gallery SHALL support up to 640 selected items across pages with label replacement, progress, per-item retries and grouped conditional undo and redo.

#### Scenario: A committed batch is replayed after another writer changes a title

- **WHEN** a committed batch is replayed after another writer changes a title
- **THEN** the API returns existing receipts without a new mutation, history entry or sequence increment and preserves the later title

### Requirement: Conflict resolution

The gallery SHALL preserve drafts and require explicit resolution of overlapping concurrent edits.

#### Scenario: A newer revision wins during conflict resolution

- **WHEN** a newer revision wins during conflict resolution
- **THEN** the attempted overwrite fails and the user can review the new differences
