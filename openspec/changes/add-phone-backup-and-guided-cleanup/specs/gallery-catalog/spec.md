# Verified gallery publication

## ADDED Requirements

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

#### Scenario: Metadata is incomplete

- **WHEN** a newly published file lacks a reliable capture date
- **THEN** its original filename is retained, its initial editable title derives from that filename and its date remains unknown without substituting upload time
