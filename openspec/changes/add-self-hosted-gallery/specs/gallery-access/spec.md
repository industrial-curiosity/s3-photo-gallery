# Gallery access

## ADDED Requirements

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

### Requirement: Removal

The gallery SHALL purge connector records, cached content and active sessions across tabs on forget.

#### Scenario: A forgotten library is reopened

- **WHEN** a forgotten library is reopened
- **THEN** the client requires fresh credentials and offers no previous cached content
