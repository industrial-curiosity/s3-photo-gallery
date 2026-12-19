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
