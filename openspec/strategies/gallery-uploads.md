# Standalone uploads from S3 Photo Gallery

This interim strategy is input for a separate OpenSpec proposal. Uploads have no dependency on the navigation and download release.

## Product boundary

A user opens the gallery on a phone or computer, chooses Upload, selects files and sees each file become available in the same library across devices. The website, owner API, processing, recovery, deployment and documentation all belong to s3-photo-gallery. No step may require photo-copy, a desktop agent, a shared executable, a source checkout or a manual import. A clean installation must have a gallery-owned path to a compatible empty library.

The [current design](../../docs/gallery-design.md) gives the gallery read-only access to media and assigns ingestion elsewhere. The follow-up proposal must explicitly revise that boundary and the [OpenSpec context](../config.yaml) for opt-in upload deployments. Keep existing libraries compatible with the v2 data format. Leave browsing and editing deployments unchanged by default.

## Suggested first experience

- Offer multi-file selection and desktop drag and drop. Show per-file transfer progress, verification, publishing, preview readiness and actionable errors.
- Let users retry individual failures and cancel before publication. Explain when an interrupted transfer requires selecting the local file again. Closing the page after the server accepts a completed transfer should leave processing running.
- Preserve the original bytes and filename. Start with the filename as the editable title, recover embedded capture time and offset where reliable and leave unknown dates unset. Reuse existing metadata editing after publication.
- Identify byte-for-byte duplicates across names. Show the existing item or report that it is in Trash. Preserve all existing edits and visibility. Different bytes remain separate even when filenames match.

## Candidate architecture for review

| Stage | Gallery responsibility | Failure and recovery |
| --- | --- | --- |
| Authorize | Extend the owner authorizer to pass a verified connector identity and upload permission. Check it on every upload operation. Bind a server-generated job ID to the library, catalog generation, connector and file limits. | Reject missing grants, stale bindings and quota violations before signing. Hide controls on older APIs. |
| Transfer | Issue a short-lived upload grant for a unique private staging key. Send bytes directly from the browser to S3. Scope write access to staging and configure exact origin and method rules. | Track the accepted object version and size. Expire abandoned versions and incomplete multipart transfers. Recheck permissions before accepting completion. |
| Schedule | Persist job status in the owner catalog under a distinct key prefix. On completion, enqueue a reference for an independent gallery worker. | Make completion idempotent. Reconcile jobs stranded between durable acceptance and enqueue. Retry transient errors with limits and isolate exhausted jobs for review. |
| Verify | Read the accepted version, validate actual media type and dimensions, compute SHA-256 and size from bytes, extract metadata and enforce decoder limits. | Reject corrupt, oversized or unsupported files before publication. Keep rejected bytes private until cleanup. |
| Publish | Give only the processing role conditional create access to final originals and previews. Verify stored bytes and commit a new media row, browse entries, sequence and change record atomically in the bound catalog. | Recheck catalog identity and current ownership. On races, verify and reuse matching bytes, preserve any existing row and reconcile ambiguous acknowledgements by job ID. |
| Display | Generate compatible 320 and 1280 WebP previews and video posters. Track pending, ready and failed states. Trigger normal gallery synchronization after publication and preview updates. | A preview failure leaves a verified original available with a placeholder. Retry previews independently and never overwrite conflicting objects. |

Use explicit completion to scope queue traffic to gallery jobs and avoid subscribing to every write in a shared bucket. Acknowledge work only after durable progress. Ignore unrelated, duplicate, canceled and out-of-order messages. Ensure a lost browser response can be recovered from job status. Serialize cancellation against publication so a late cancellation cannot delete an original.

## Operational trade-offs

A candidate deployment adds private staging with lifecycle cleanup, a work queue and dead-letter queue, a processing worker and narrowly scoped execution roles. Job records could reuse the existing table. Evaluate a dedicated staging bucket to isolate upload CORS, version retention and cleanup from the owner's media bucket. Preserve final objects on stack removal. Keep AWS credentials and permanent write authority out of the browser.

Direct transfer avoids routing large files through the existing 28-second API handler. Asynchronous processing adds staging storage, verification reads, compute, queue requests and status writes. Cap concurrent jobs and bytes per library. Track queue age, rejected files, retry exhaustion, unindexed originals and cleanup failures without logging filenames, credentials or signed links.

## Decisions for the upload proposal

1. Decide who can upload. Prefer explicit grants per connector with existing keys disabled by default. Guest links would require separate abuse controls and revocation.
2. Set file and batch limits, initial formats and resume guarantees. Test mobile HEIC and MOV samples, video poster generation, memory use and large transfers before choosing worker packaging and runtime. Compare bounded single transfers with multipart recovery.
3. Define gallery-only setup for empty and existing libraries, permission upgrades, storage retention and cost limits. Specify how a disabled deployment drains accepted work and revokes further grants.
4. Establish compatibility fixtures for original IDs, dates, preview recipes, duplicate grouping and concurrent v2 writes. Decide how to recover an orphaned original or mismatched preview without destructive cleanup.

## Evidence needed before rollout

Use synthetic files and a disposable library. Demonstrate setup and upload with only this repository installed. Verify the original by downloading it from a second device and comparing bytes. Exercise duplicate uploads during concurrent catalog updates, a trashed duplicate, failed preview generation, lost acknowledgements, tab closure, cancellation, replay, connector revocation and cross-library denial. Confirm that rollback stops admissions and preserves published data. Obtain explicit owner approval before deploying or testing against AWS.
