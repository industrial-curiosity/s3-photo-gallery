# gallery-storage-usage Specification

## Purpose
Define how visible galleries measure, share and display library storage and distinguish estimates from measured totals.

## Requirements
### Requirement: Open library totals

The gallery SHALL display the combined current object bytes for the open library's originals and v1 thumbnails, with separate subtotals available by pointer, keyboard and touch. The API SHALL derive both paths from the authenticated library binding.

#### Scenario: Library shares its bucket

- **WHEN** the library has 900 MB of originals including Trash and 100 MB of thumbnails alongside another library and old versions
- **THEN** the header shows 1 GB and the breakdown shows 900 MB and 100 MB regardless of filters or Trash view

#### Scenario: Misdirected request

- **WHEN** a caller supplies a different prefix or an obsolete generation
- **THEN** the API rejects the request before listing or updating a summary

#### Scenario: Switching connections

- **WHEN** a measurement response arrives after switching libraries or locking
- **THEN** the previous library's usage stays hidden and cannot update the new library's cache

### Requirement: Client-driven shared refresh

The gallery SHALL share successful measurements across clients of the same library binding and generation. Only a visible, online client with an open library SHALL initiate or advance a measurement when missing or at least 15 minutes old.

#### Scenario: First use and empty library

- **WHEN** no measurement exists
- **THEN** the gallery shows a pending state without blocking browsing and displays zero only after both empty listings finish

#### Scenario: Concurrent refresh and interrupted delivery

- **WHEN** two tabs request a due measurement and one loses a response after a page batch commits
- **THEN** one shared pass advances and a retry counts each committed page once, with the previous total visible until completion

#### Scenario: No active viewer

- **WHEN** all viewers hide, close or disconnect during a pass
- **THEN** no new refresh requests run until an eligible viewer returns and checks the shared state

#### Scenario: Failure and recovery

- **WHEN** a later page fails after earlier pages succeed
- **THEN** the last successful value and timestamp remain available with a failure indication and a visible client can retry after backoff without publishing partial totals

#### Scenario: Compatibility

- **WHEN** an owner API lacks the storage capability
- **THEN** the gallery omits the indicator and continues normal browsing and editing

### Requirement: Freshness display

The header SHALL show black text for the first two minutes after measurement and continuously fade to light grey at 15 minutes, holding there until a newer measurement arrives. Users SHALL have a readable textual age and status independent of color.

#### Scenario: Age progresses

- **WHEN** a measurement reaches 2, 8.5 and 15 minutes in the default display
- **THEN** the text is respectively #000000, #5A5A5A and #B3B3B3 and remains pale during a delayed refresh

#### Scenario: Offline return

- **WHEN** a user reopens a persisted 20-minute-old measurement offline
- **THEN** it appears light grey with its original age and offline status, and a successful new measurement restores black

### Requirement: Interim estimates

The gallery SHALL apply best-effort estimates for observed storage additions and removals using known sizes and measured thumbnail averages. Estimates SHALL be identified and SHALL preserve the last measurement time.

#### Scenario: Addition and removal

- **WHEN** a completed sync adds a 10 MB original with two ready thumbnails averaging 50 KB each
- **THEN** the estimate increases by 10.1 MB once and a confirmed physical removal of that item reverses the adjustment

#### Scenario: Unchanged storage

- **WHEN** a user filters, edits, moves an item to Trash, restores it or receives a repeated change
- **THEN** usage does not change from those actions

#### Scenario: Reconciliation

- **WHEN** a new measurement covers previously estimated changes and an unreported object deletion
- **THEN** its measured bytes replace covered estimates without counting them twice and reflect the deletion

### Requirement: Permanent deletion estimates

The gallery SHALL label estimated current bytes before confirmation, disclose missing sizes and historical version exclusions and reconcile verified cleanup with the shared measurement.

#### Scenario: Older versions present

- **WHEN** a 10 MB original has 20 MB of older versions and unknown preview sizes
- **THEN** the confirmation identifies 10 MB as known current content and explains both exclusions

#### Scenario: Partial cleanup and replay

- **WHEN** cleanup fails, later succeeds and its success receipt is replayed
- **THEN** the gallery reports no premature savings and reconciles current storage once without subtracting retained history from current totals
