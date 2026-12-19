# Gallery rehearsal results

## Disposable AWS integration

On 18 December 2026 the gallery and the photo-copy host executable with v2 support (producer commit 0042fdb) shared a disposable us-east-1 table and private bucket. The test used a fresh temporary workspace, synthetic PNG and restricted producer role. Both temporary stacks and the local workspace were removed after the run. Routine verification now uses local mocks. No production library or public DNS was changed.

- The producer imported, edited and migrated the image. The deployed API read the tag facet and returned the correct item.
- A request with an invalid key was rejected. API preflight allowed the configured synthetic origin. IAM policy simulation allowed the intended partition and denied its similarly named sibling.
- A signed GET returned the expected CORS origin and the original SHA-256 matched the media ID.
- The gallery saved a title. The producer refreshed and saw it, then wrote a newer title. Replaying the gallery operation returned the original receipt and preserved the later producer title.
- The API stack diff passed before deployment. Website-only, combined and API-only synthesis used isolated test configurations. The public website was not deployed.

## Producer handover

Keep source IDs and approval local. The shared v2 writer path worked on one new asset. Continue producer-side thumbnail preparation and resumable repair for pending previews. Verify the private WebP keys, recipe, decoded dimensions and SHA-256 at each size. Preserve the latest cloud metadata and cloudTrashed on a repair. Exercise missing host codecs and interrupted work with synthetic fixtures. Keep v1 writers isolated.

The run did not test v1 conversion or rollback, real thumbnail generation, large-scale AWS throughput, public DNS or a production cutover. Do not repeat live tests automatically. Use mocks for follow-up checks.
