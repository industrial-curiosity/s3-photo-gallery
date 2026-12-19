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
