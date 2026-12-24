# gallery-catalog Specification

## Purpose

Define the shared v2 catalog contract for isolated libraries, consistent browsing, synchronization and replay-safe edits.

## Requirements

### Requirement: Catalog isolation

The gallery SHALL require an active v2 Browse index, ready CONTROL record and matching pinned catalog identity and generation.

#### Scenario: A legacy, rebuilding or replaced catalog is encountered

- **WHEN** a legacy, rebuilding or replaced catalog is encountered
- **THEN** the client refuses writes and never reuses snapshots across generations

### Requirement: Portable metadata

The gallery SHALL preserve unknown JSON and row fields, exact timestamps, decimal precision, manual date protection and combined verified albums for identical whole-file hashes.

#### Scenario: Another workspace contributes a different album for the same asset

- **WHEN** another workspace contributes a different album for the same asset
- **THEN** both memberships survive without exposing source identities, approval, paths, local Trash or UNSET state

### Requirement: Indexed navigation

The gallery SHALL query active or trashed timeline and dated category or tag facets by cursor without a table scan.

#### Scenario: A stale index entry references a moved item

- **WHEN** a stale index entry references a moved item
- **THEN** strong base reads exclude the stale hit and preserve the ordering of valid results

### Requirement: Incremental synchronization

The gallery SHALL display the first indexed page before completing a consistent local index and mark incomplete searches.

#### Scenario: Changes occur during a snapshot

- **WHEN** changes occur during a snapshot
- **THEN** the client replays contiguous changes through a fresh watermark and rebuilds on gaps before reporting exact totals

### Requirement: Transactional updates

The gallery SHALL conditionally update CONTROL, media, affected facets, suggestions, immutable change and receipt together.

#### Scenario: An edit replaces all fifty tags

- **WHEN** an edit replaces all fifty tags
- **THEN** the transaction replaces each fixed slot once and increments the library sequence once

### Requirement: Original calendar day

The gallery SHALL use inclusive original capture days for filtering and UTC instants for timeline ordering.

#### Scenario: Capture across a UTC boundary

- **WHEN** a user filters for January 1 and an asset was captured at 00:30 on January 1 at UTC+02
- **THEN** the asset matches January 1 even though its timeline instant falls on December 31 UTC

### Requirement: Bound reads and replay

The API SHALL bind cursors and write manifests to the selected library and generation, enforce bounded pages and unique targets, and preserve immutable operation receipts through retries.

#### Scenario: Invalid continuation or changed operation

- **WHEN** a caller reuses a cursor for a different filter or submits a different payload under a recorded operation ID
- **THEN** the API rejects the request without moving data or exposing another library

#### Scenario: Interrupted delivery

- **WHEN** a response is lost after a chunk commits and the client resumes the pending manifest
- **THEN** the same operation IDs recover committed outcomes and only outstanding edits can advance revisions and sequence

#### Scenario: Disjoint and overlapping edits

- **WHEN** a single edit carries a stale revision and the common base
- **THEN** unchanged target fields can be merged while overlapping changes require resolution, including capture date provenance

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

### Requirement: Native transfer verification

The gallery SHALL preserve selected bytes under the lowercase whole-file SHA-256 ID, verify S3 transfer integrity and object size, and distinguish multipart checksums from the catalog ID. It SHALL avoid routine full readback when sufficient evidence exists.

#### Scenario: A new multipart transfer succeeds

- **WHEN** all intended consecutive parts match their expected checksums and lengths, S3 confirms conditional assembly and the stored object matches the expected evidence
- **THEN** the API records verification for that object and publishes once without downloading the entire file again

#### Scenario: A previous backup exists

- **WHEN** the selected hash and size match a current active record and the stored checksum evidence or prior verification for the same immutable object is still valid
- **THEN** the gallery reuses that original without another transfer or full read

#### Scenario: A legacy object lacks evidence

- **WHEN** an active match lacks comparable checksums and trustworthy verification
- **THEN** the API offers bounded, resumable verification of that same object against selected bytes, without sending the full original to the phone
- **AND** a missing range, changed version, digest mismatch or interruption prevents confirmation until successfully resolved

#### Scenario: Invalid or inconclusive completion

- **WHEN** part order, size, checksum or final object evidence disagrees, or completion is ambiguous
- **THEN** the API withholds success, reconciles uncertain outcomes and refuses to overwrite conflicting bytes or publish a false match

### Requirement: Cooperative v2 ingestion

The gallery SHALL coordinate publication with the shared writer lock, v2 catalog identity, revision checks and atomic change journal. Originals SHALL remain immutable and recoverable independently of preview success.

#### Scenario: Two writers or a purge contend

- **WHEN** photo-copy, another upload or permanent deletion competes for the same ID
- **THEN** only the lock owner publishes, others retry from current evidence and no delayed request resurrects a removed item
- **AND** an intentional new import after completed cleanup can proceed with fresh authorization

#### Scenario: Matching and distinct media

- **WHEN** identical bytes arrive under different names or different bytes share a filename
- **THEN** identical bytes reuse the existing item with all edits, visibility and provenance intact, while distinct bytes get separate IDs even when visually similar

#### Scenario: Preview creation fails

- **WHEN** the supplied original is verified but a preview fails
- **THEN** the original becomes available to another connected device with a retryable placeholder and repair can complete without rewriting it

### Requirement: Dated backup publication

Every original newly published through PWA backup SHALL have a valid, non-placeholder timestamp and a recorded source. The catalog SHALL retain the original filename and derive the initial editable title from it. Timestamp selection SHALL leave original bytes and content identity unchanged.

#### Scenario: A new original is published

- **WHEN** a backup is published with a resolved timestamp
- **THEN** its stored date, Browse ordering, date filters and synchronized gallery views use the same timestamp, preserving the recorded day, precision and any explicit offset
- **AND** a second device can distinguish capture metadata, estimates and manual dates

#### Scenario: An invalid date reaches the API

- **WHEN** a client attempts to publish a new original with a missing, malformed or unknown sentinel timestamp
- **THEN** the API prevents undated publication and reports how to supply a valid date without losing previously verified bytes

#### Scenario: Existing dates and edits survive

- **WHEN** an existing item is matched, restored, edited in an unrelated field or given a new preview
- **THEN** its date and source remain unchanged, including any manual correction
- **AND** legacy undated records remain readable without an automatic bulk rewrite
