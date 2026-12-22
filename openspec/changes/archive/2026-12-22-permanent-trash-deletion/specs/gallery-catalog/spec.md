# Conditional permanent removal

## ADDED Requirements

### Requirement: Conditional permanent removal

The owner API SHALL remove only matching trashed revisions, take the per-asset writer lock before removing catalog entries and retain it through cleanup. It SHALL verify removal of all original and thumbnail versions and markers before declaring success. It SHALL retain replay evidence without blocking later imports.

#### Scenario: Restore wins

- **WHEN** an item is restored or edited before claim
- **THEN** the stale request skips it without touching storage

#### Scenario: Concurrent upload

- **WHEN** a producer holds the asset lock
- **THEN** the purge skips that asset and cannot remove its bytes

#### Scenario: No producer flag

- **WHEN** the owner has stopped older writers and confirms deletion on a ready catalog without a coordination flag
- **THEN** the gallery still acquires the lock atomically and proceeds without waiting for a producer upgrade

#### Scenario: Cleanup interrupted

- **WHEN** removal has committed but storage cleanup remains incomplete
- **THEN** the lock excludes cooperating writers until verification succeeds, after which a new import can acquire it

#### Scenario: Partial batch failure

- **WHEN** one version fails in a successful HTTP response and a neighboring key shares the prefix
- **THEN** the target remains incomplete, retry processes outstanding versions only and the neighbor survives

#### Scenario: Replay and re-import

- **WHEN** an acknowledgment is lost and the same file is re-imported after completion
- **THEN** the original manifest returns its recorded outcome and neither replay nor delayed cleanup deletes the new upload

#### Scenario: Conflicting retry

- **WHEN** a manifest ID is reused with different revisions
- **THEN** the API rejects the mismatch without additional work

#### Scenario: Catch-up across deletion

- **WHEN** an offline reader requests an edit preceding a removal whose media row is gone
- **THEN** the reader receives a sequenced removal, preserves continuity and still treats unexplained gaps as errors
