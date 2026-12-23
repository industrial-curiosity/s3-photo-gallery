# Owner upload access

## ADDED Requirements

### Requirement: Owner-controlled standalone ingestion

The gallery SHALL support opt-in uploads with all current owner keys, independently of photo-copy. Existing configurations SHALL retain current behavior by default.

#### Scenario: Fresh installation

- **WHEN** an owner chooses a new upload-enabled library and configures a trusted site and owner key
- **THEN** the gallery tools can provision private retained storage and a ready isolated v2 catalog, connect to an empty library and upload the first file without external ingestion software

#### Scenario: Existing library and older deployments

- **WHEN** the owner enables uploads on a compatible existing API
- **THEN** all valid owner keys gain the advertised capability without key replacement, migration or replacement of storage
- **AND** older or disabled APIs continue to support their existing features without offering unavailable upload actions

#### Scenario: Shared bucket

- **WHEN** an operator reviews the upload CORS change
- **THEN** it covers only configured origins and required methods and headers, preserves unrelated rules, detects concurrent edits and verifies the applied result
- **AND** declining leaves the bucket unchanged and reports any missing transfer configuration

### Requirement: Restricted upload grants

The API SHALL authenticate upload and configuration operations, bind each job to the pinned library and verified owner key identity and restrict temporary grants to server-derived targets. No permanent AWS credential or owner bearer secret SHALL travel with a media transfer.

#### Scenario: Unauthorized or mismatched operation

- **WHEN** a key is revoked, a client supplies a foreign job, key path or library, or an operation refers to stale catalog identity
- **THEN** the API refuses the operation without signing, completing or publishing and without revealing another library's data

#### Scenario: An upload grant outlives the session

- **WHEN** a part URL issued before revocation is used before expiry
- **THEN** it cannot authorize completion, catalog changes, overwriting a published original or changes to another part
- **AND** further grants and completion require current authorization
