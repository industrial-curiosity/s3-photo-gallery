# Gallery manager changes

## ADDED Requirements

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
