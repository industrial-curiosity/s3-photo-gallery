# Permanent deletion controls

## ADDED Requirements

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
