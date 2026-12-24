# gallery-access Specification

## Purpose

Define how owners deploy the gallery and how users connect, authenticate, switch libraries and remove saved access.

## Requirements

### Requirement: Independent deployments

The gallery SHALL support API only, website only and combined deployments with full self-hosting recommended.

#### Scenario: An owner removes a combined deployment

- **WHEN** an owner removes a combined deployment
- **THEN** the existing private bucket, original objects and catalog remain intact

### Requirement: Publisher trust

The gallery SHALL require explicit opt-in to photos.industrialcuriosity.com and disclose hosted code access before accepting credentials.

#### Scenario: An owner uses the default self-hosted configuration

- **WHEN** an owner uses the default self-hosted configuration
- **THEN** no request, telemetry, credential or release check goes to the publisher

### Requirement: Authorization

The gallery SHALL authenticate every data route through an owner Lambda authorizer scoped to one library, without user registration.

#### Scenario: A revoked secret or an attempt to select another bucket reaches the API

- **WHEN** a revoked secret or an attempt to select another bucket reaches the API
- **THEN** access fails without issuing media URLs or logging secrets

### Requirement: Local connectors

The gallery SHALL support multiple local endpoints, session keys and optional passphrase-encrypted persistence.

#### Scenario: A user switches libraries while requests are pending

- **WHEN** a user switches libraries while requests are pending
- **THEN** the new view discards old responses and never forwards credentials to another endpoint

### Requirement: Resume the selected library in this tab

The gallery SHALL remember the selected connector by ID for each tab session. Reloading an open library SHALL automatically return to that library and its saved view when the matching session is usable, without requiring another selection or an Open library click.

#### Scenario: Two tabs have different active libraries

- **WHEN** a user opens Family in one tab, opens Work in another and reloads the first tab
- **THEN** the first tab resumes Family with its own view and selection, regardless of the shared connector list order, and the second tab stays on Work

#### Scenario: Switching libraries

- **WHEN** the user switches libraries and reloads while the new library still needs credentials
- **THEN** the new library stays selected and the user is prompted only for the required credentials, while canceling a switch keeps the original library active

#### Scenario: Reload after Lock

- **WHEN** the user locks the gallery and reloads
- **THEN** the gallery stays on the connection screen with the chosen library preselected, even for an explicitly remembered plaintext key

#### Scenario: The selected connection is forgotten

- **WHEN** the selected connector is forgotten in any tab
- **THEN** affected tabs clear its session choice and cannot automatically reopen it or silently open another library on reload

#### Scenario: Safe recovery

- **WHEN** the tab lacks a usable session, a connector is missing, authentication fails or the pinned library identity changes
- **THEN** the gallery returns to setup with a valid choice retained where possible, offers recovery and never reuses credentials for a different endpoint or library

### Requirement: Removal

The gallery SHALL purge connector records, cached content and active sessions across tabs on forget.

#### Scenario: A forgotten library is reopened

- **WHEN** a forgotten library is reopened
- **THEN** the client requires fresh credentials and offers no previous cached content

### Requirement: Owner onboarding and media CORS

The operator tools SHALL accept the producer's v2 settings and region locally, generate a private connector key separately from the verifier configuration, refuse accidental file replacement and scope deployment to the selected owner API.

#### Scenario: An owner deploys against a shared bucket

- **WHEN** the approved deployment completes, even without stack changes
- **THEN** the wrapper checks the expected bucket owner and GET, HEAD and Range access for the configured origins and reports connection details without disclosing the secret

#### Scenario: The bucket needs a rule

- **WHEN** the owner approves the proposed stack-specific rule
- **THEN** the wrapper rechecks for concurrent changes, places the managed rule first, preserves unrelated rules in order and verifies the result

#### Scenario: A bucket update cannot proceed

- **WHEN** the owner declines, the existing configuration changes before the write or a check fails
- **THEN** the tool leaves the deployment intact, avoids overwriting a detected concurrent change and distinguishes manual setup or retry from verified access

#### Scenario: Reconnecting to an existing deployment

- **WHEN** an operator requests connection details
- **THEN** the tool validates the stack account, HTTPS endpoint and matching key verifier, displays the library, origin, endpoint and key path, and requires explicit consent before copying a secret on a supported terminal

#### Scenario: An allowed origin is already covered

- **WHEN** the existing first matching rules cover the required methods, origin, range header and exposed response headers and any managed rule is current
- **THEN** the tool verifies coverage without issuing a bucket write

### Requirement: Device key choices

The client SHALL default to tab session keys, offer endpoint-bound passphrase protection with compatibility for previously encrypted keys and require explicit risk acceptance for unencrypted persistence.

#### Scenario: A user reloads or locks the tab

- **WHEN** the tab reloads with a matching session or the user locks it
- **THEN** reload retains that session and Lock removes all session keys in the tab while explicitly remembered unencrypted keys remain available with a warning

#### Scenario: A user cancels persistence or changes endpoints

- **WHEN** the user cancels Remember key or attempts to unlock a credential against a different endpoint
- **THEN** cancellation leaves persistence off and a mismatched credential is never sent

#### Scenario: Rotation and revocation

- **WHEN** the owner deploys overlapping verifier IDs and subsequently removes the old ID
- **THEN** the new key continues working, the removed key cannot obtain fresh authorization and previously issued media URLs expire independently

### Requirement: Two published website releases

Each website deployment SHALL package only the incoming release, publish its immutable assets before changing the entry files and retain the current and immediately preceding published versions in the website bucket. Cleanup SHALL use release identity independently of object age, S3 Versioning and upload order. It SHALL leave unrelated keys, stable entry files, private media, catalogs and API-only deployments untouched.

#### Scenario: First publication and repeat deployment

- **WHEN** a new website publishes its first release or deploys the same release again
- **THEN** it needs no previous tag and a repeat preserves the existing release pair

#### Scenario: Three releases and an abandoned upload

- **WHEN** A and B were published, X uploaded only assets, and C publishes after B
- **THEN** the site retains C and B including their versioned workers, removes A and X even across multiple listing pages and serves C at the stable entry

#### Scenario: Incomplete publication or stale cleanup

- **WHEN** publication fails before the entry deployment completes or the active manifest no longer identifies the cleanup target
- **THEN** cleanup removes no files for that request and the previous published release remains available

#### Scenario: Retry after a partial delete

- **WHEN** S3 reports an error for one key in a removal batch
- **THEN** the deployment reports the error and a retry can remove remaining obsolete keys without touching either protected release

#### Scenario: Removing a stack

- **WHEN** CloudFormation deletes the retention resources
- **THEN** their handlers delete no objects

### Requirement: Password-manager compatible connector sign-in

The gallery SHALL identify the API endpoint as the login username and the connector key as the current password using standard HTML autofill semantics. It SHALL preserve the visible field labels, manual entry, explicit submission and existing device storage choices.

#### Scenario: First connection with a password manager

- **WHEN** a user opens Add a library after any required hosted trust acceptance
- **THEN** the sign-in form exposes API endpoint with `autocomplete="username"` and Connector key with `autocomplete="current-password"`, distinct from Display name
- **AND** the text input named `username` and masked input named `password` precede Display name so that matching by field name or by the preceding text input identifies the endpoint
- **AND** autofill alone neither opens a library nor enables Remember key

#### Scenario: Multiple libraries on one gallery site

- **WHEN** a user fills a login for a different endpoint while a saved library is selected
- **THEN** the gallery rejects a mismatched endpoint before sending the key and leaves both connectors intact
- **AND** changing the selection clears previous credential input

#### Scenario: Manual sign-in and encrypted unlock

- **WHEN** no manager fills the fields or an encrypted connector is awaiting its passphrase
- **THEN** manual sign-in and normal unlock remain available and the gallery never interprets a local passphrase as a connector key

### Requirement: Reset local passphrase with library credentials

The gallery SHALL offer Reset passphrase from a saved encrypted library's unlock screen without requiring the previous passphrase. It SHALL authenticate the supplied connector key against the saved endpoint, catalog and generation before replacing the encrypted credential on this device.

#### Scenario: Successful reset

- **WHEN** the user chooses Reset passphrase, submits valid credentials and confirms a new passphrase meeting the existing minimum
- **THEN** the same connection opens with the verified key and its local protection uses the new passphrase
- **AND** after Lock the new passphrase unlocks the connection and the old one no longer works when distinct
- **AND** the connector ID, settings, cached data, duplicate links and pending work survive

#### Scenario: Rotated connector key

- **WHEN** the saved key has been revoked and the user supplies a replacement accepted by the same pinned library
- **THEN** reset protects the supplied replacement without needing the old key, issuing another key or modifying server permissions

#### Scenario: Verification cannot succeed

- **WHEN** the key is invalid, the endpoint differs, the catalog or generation has changed, or the API cannot be reached
- **THEN** the gallery identifies the failure without exposing credentials, leaves the saved connection unchanged and permits retry or cancellation

#### Scenario: Replacement does not complete

- **WHEN** the user cancels, enters a short passphrase, or encryption or local storage fails before replacement
- **THEN** the previous encrypted credential remains intact and no plaintext fallback, new session or duplicate connection is created

#### Scenario: Reset becomes stale

- **WHEN** the selected library changes or another tab removes or replaces the saved credential before a pending reset completes
- **THEN** the stale result cannot reopen, recreate or overwrite the connection or affect another library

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
