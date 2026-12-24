## Why

A newer website sent timestamp fields that an older owner API rejected, even though both advertised Phone backup. Users saw a generic error after starting the upload. Each website release needs to know which API contract it requires and explain incompatibilities before work starts.

## What Changes

- Embed the website's required API version for full functionality and the individual operations that need it. Raise a requirement only after a deployed breaking change makes an older contract insufficient. Compatible updates leave it unchanged.
- Report the serving API version in a browser-readable response header. Check it per library before dependent operations and throughout the session.
- **BREAKING** for unverified upload integrations. Pause timestamp-dependent uploads when the required contract cannot be confirmed. Keep compatible features available, preserve pending work and show a persistent warning with recovery steps.
- Warn before deploying either side about dependencies, rollout order and unverifiable peers, including rollback. Protect independently hosted libraries without central discovery.

## Capabilities

### New Capabilities

- `gallery-api-compatibility` — Release requirements, deployment warnings, API version reporting and operation-specific compatibility checks.

### Modified Capabilities

None. Existing authorization, library identity checks, capability flags and website update rules continue to apply.

## Impact

The website publisher, self-hosting operators and API owners release their components independently. Changes affect the release build, deployment commands, API handler, API Gateway CORS, connector and operation controls. The first dependency is the timestamp contract in [Phone backup](../add-phone-backup-and-guided-cleanup/specs/gallery-catalog/spec.md). This proposal leaves its data rules intact.

No new infrastructure, external registry, publisher access, catalog migration, S3 CORS changes or photo-copy release is required. Explicit rechecks and resuming after a compatibility change can incur normal API request costs. Automatic upgrades, forced simultaneous deployment and retrofitting already installed clients are outside scope.
