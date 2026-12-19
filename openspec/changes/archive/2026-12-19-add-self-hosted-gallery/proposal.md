# Self-hosted photo gallery

## Why

A migrated library needs a fast, editable browser interface without giving the publisher credentials or custody of private media. The first 50,000-item import needs a compatible catalog before either application writes to it.

## What Changes

- Deploy an owner-operated API with or without the installable website. Offer the public website under explicit publisher trust.
- Connect multiple libraries locally and serve private previews and originals directly from owner storage.
- **BREAKING** Require an isolated v2 catalog for gallery writes. Preserve legacy libraries and coordinate changes to photo-copy exclusively through its handover.
- Provide indexed browsing, cached search, the migration manager’s media editing workflow, independent gallery Trash and replay-safe bulk actions.
- Support owner configuration discovery, reviewed media CORS changes, endpoint-bound remembered keys, explicit plaintext opt-in and compatible shell upgrades.
- Load originals in the editor and fullscreen. Add missing-label filters, fixed page sizes, local duplicate groups and shared-label editing that protects partial tags.
- Resume the active library on same-tab reload and share rotation and Trash actions across cards and the editor. Expose media type in the toolbar and center video length at the bottom of cards with fullscreen above the action menu on the right.
- Exclude registration, favorites, sharing, private collections, original replacement and permanent deletion.

## Capabilities

### New Capabilities

- `gallery-access` covers deployment, trust and connector isolation.
- `gallery-catalog` covers v2 queries, integrity and synchronization.
- `gallery-client` covers installation, updates, caching and media delivery.
- `gallery-manager` covers browsing, editing and conflict recovery.

### Modified Capabilities

None.

## Impact

The CDK entry point and stacks, handlers, static site, build tools, tests and operator documentation change. Owners pay for API requests, processing, catalog operations, storage and transfer. The optional public origin distributes static files only. Producer provisioning, asset preparation and conversion remain in photo-copy.
