# Connector sign-in and recovery

## ADDED Requirements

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
