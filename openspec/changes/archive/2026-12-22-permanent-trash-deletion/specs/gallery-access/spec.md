# Deletion with the library connector

## ADDED Requirements

### Requirement: Deletion with the existing connector

The owner API SHALL use the same valid library connector key for browsing, permanent deletion and recovery. It SHALL require the pinned ready v2 catalog and library identity. Neither a separate deletion permission nor a producer capability flag SHALL be required.

#### Scenario: First use and upgrade

- **WHEN** a new or existing connector opens an updated owner API without a deletion allowlist or advertised producer coordination
- **THEN** the normal key exposes the deletion capability, permits confirmed Trash deletion and can inspect and resume unfinished work without key replacement or configuration edits

#### Scenario: Older gallery API

- **WHEN** the connected gallery API itself does not implement deletion
- **THEN** the client omits unsupported controls and keeps ordinary Trash and Restore available

#### Scenario: Forged or revoked request

- **WHEN** a caller supplies another library, a bucket path, a foreign manifest, stale generation or invalid or revoked key
- **THEN** the API rejects the request before disclosing progress or deleting data

#### Scenario: Normal key rotation

- **WHEN** the owner revokes a connector and issues a replacement for that library
- **THEN** the old key loses access and the replacement can resume the library's unfinished deletions without separate enrollment

#### Scenario: Hosted client

- **WHEN** a user connects to publisher-hosted code
- **THEN** the trust disclosure explains that the normal connector permits permanent deletion before the user entrusts credentials
