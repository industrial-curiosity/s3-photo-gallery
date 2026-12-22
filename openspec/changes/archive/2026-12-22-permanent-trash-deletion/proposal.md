# Permanent deletion from Trash

## Why

Trash currently retains every byte. Owners need a deliberate way to reclaim space, including older versions that remain billable after an ordinary S3 delete.

## What Changes

- Add Delete permanently to Trash for one item or a selection and Empty Trash for the entire connected library, including filtered-out items. Confirm scope, count, estimated space and loss of undo.
- Remove all versions and delete markers of each confirmed original and both gallery thumbnails. Keep ordinary Trash and Restore reversible. Skip restored or changed items.
- Resume interrupted work, report partial failures and remove deleted items from other devices on sync. Preserve local photo-copy files and allow later re-import without a blocklist.
- Use the same connector key for browsing, deletion and recovery. Keep the temporary asset lock without requiring a producer feature flag. Exclude scheduled expiry, backup erasure and deletion from the active library.

## Capabilities

### New Capabilities

### Modified Capabilities

- `gallery-manager` — confirmation, progress and recovery for all three scopes.
- `gallery-access` — normal connector authorization and isolation of version deletion.
- `gallery-catalog` — conditional removal, version cleanup and sync after deletion or re-import.
- `gallery-client` — removal from local caches and open views.
- `gallery-storage-usage` — distinguish estimates from confirmed reclamation.

## Impact

Extend the PWA, owner API, authorizer, CDK binding and shared v2 protocol. Reuse the existing Lambda functions, routes, bucket and table. No new service or central data flow. Owners pay for version enumeration, API execution, coordination and retained receipts. Every valid library connector gains deletion authority when the API is upgraded. Hosted code entrusted with that key gains the same ability.

Coordinate concurrent writes through a photo-copy handover. Its implementation belongs in that repository. Until all writers honor the lock, keep older writers stopped during deletion and retries. The owner will test on their chosen library.
