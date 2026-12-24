# Phone backup and guided cleanup

## Why

People need to know which selected phone photos and videos are still missing from their private gallery before freeing space. Today the gallery can download originals but relies on photo-copy for ingestion, and a photo picker can supply a different representation from the camera original.

## What Changes

- Add **Phone backup** to the iPhone and Android PWA. Use **Choose files** and **Back up files** with missing files preselected, automatic checks, persistent results and direct gallery access. Separate optional cleanup and past activity.
- Let every owner key upload on an upload-enabled API. Support both existing v2 libraries and a gallery-only installation. Preserve current behavior by default.
- Hash files and prepare metadata, WebP previews and video posters on the device. Use private, conditional S3 writes and native integrity checks. Reserve full reads for inconclusive evidence.
- Give every new desktop and mobile PWA backup a usable timestamp. Prefer original capture evidence, preserve local times without a known offset and use file modification time as the last automatic fallback. Identify estimates and protect manual corrections.
- Show verified files for guided manual cleanup. Separate uncertain originals and missing previews for comparison. Explain synced deletion risks. Never delete phone or synced media.
- Share the library's grid and viewer size and quality settings with photo-copy. Apply the latest successful save to new work, with conflict review.
- Defer native apps, camera-roll monitoring, automatic deletion, unattended processing, bulk preview regeneration and restoration of a phone's album or edit history.

## Capabilities

### New Capabilities

- `gallery-phone-backup` — Selection, queue recovery, local processing, evidence and guided cleanup.

### Modified Capabilities

- `gallery-access` — Standalone setup, upload authorization and direct browser transfer.
- `gallery-catalog` — Verified publication, deduplication and coordination with other writers.
- `gallery-client` — Shared thumbnail settings and compatible WebP output.

## Impact

The PWA, owner API, operator tools and CDK configuration change. Existing libraries reuse S3, DynamoDB and Lambda. Fresh libraries can create a retained private bucket and v2 table with Browse index. No new background service, staging bucket or publisher data plane is needed. Owners pay for stored versions, incomplete parts, requests and processing. The phone spends battery and bandwidth. Hosted code can now read selected files and exercise upload authority, so self-hosting remains recommended.

This revises the producer-only boundary in [the gallery design](../../../../docs/gallery-design.md) and replaces the worker approach in the [upload strategy](../../../strategies/gallery-uploads.md) for this change. Coordinate migration initialization and conflict behavior through the photo-copy handover only. No producer upgrade is required for standalone backup.
