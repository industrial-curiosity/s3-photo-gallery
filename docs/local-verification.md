# Local gallery verification

The [AWS rehearsal](gallery-rehearsal.md) was a one-off. All routine tests use synthetic records, mock services or local CDK synthesis without AWS lookups.

- Run `npm run build`, `npm test` and `npm run test:stacks` to check compilation, bundled handlers, catalog fixtures, stale GSI hits, conflict and receipt replay, and all three infrastructure layouts.
- Run `npm run test:browser` after installing Playwright Chromium. This uses separate browser contexts at 1280 and 390 pixels, a loopback site and a mocked owner API. It covers offline cache use, update timing, independent library choices across tab reloads, Lock, cross-tab Forget, rejected credentials, identity changes, thumbnail and editor control positions, media type filtering and restoration, centered video length at all three sizes using a local 65-second WebM, keyboard dismissal, draft prompts, failed and concurrent moves, date changes, shared and partial labels, two-click removal, failed saves, partial retries, selection restoration during indexing, undo, numbered albums, local duplicate links, original viewing, fixed page sizes, cross-page selection and the absence of publisher requests while self-hosted.
- Run `npm run test:browser -- --measure` to add 20 desktop cold and warm single-preview trials and 20 cached page changes at each viewport width. The latter uses 50,000 synthetic items, 20 items per page and a small image preloaded into IndexedDB for the tested pages. It times Next through decoding the visible previews.
- Run `npm run benchmark` for a separate 50,000-item local indexing, search and transfer estimate.

## Local results on 19 December 2026

| Check | Observed | Design target |
| --- | ---: | ---: |
| First preview, desktop, 150 ms mock request delay, p95 | 721 ms | 3 seconds |
| Single cached preview redisplay, desktop, p95 | 48 ms | — |
| Cached page, 1280 px, p95 | 107 ms | 200 ms |
| Cached page, 390 px, p95 | 39 ms | 200 ms |
| Index 50,000 rows | 100 ms | — |
| Local filter and sort, 20 trials, p95 | 118 ms | — |

The metadata fixture serialized to 16,453,061 bytes. At 5 Mbps uncompressed transfer alone would take about 27 seconds, excluding latency. The cached timings exclude initial synchronization. Both widths ran on the same host. These measurements cannot establish physical phone performance, real image decode costs, AWS index convergence or live write throughput.

The API tests simulate stale index hits, counter contention, interrupted delivery and replay. They also reject writes and signing during an interrupted build, legacy rollback or mismatched generation, then verify recovery on the original binding. They do not perform a producer conversion or reconcile live writes across a reversal.

Public hosting requires separate owner DNS, certificate, bucket and API configuration. No production endpoint, conversion or rollout is implied by these results.

## Storage and review regression checks

Run `npm run test` for the synthetic owner, client and manager checks. The owner lists 50,000 originals and 100,000 thumbnails, races leases, advances the clock and injects malformed pages and access failures. Check that partial counts stay private and CONTROL stays unchanged. The client tests move through 2, 8.5 and 15 minutes, reconnect after offline expiry and compare additions, backfill, Trash, removal and sync gaps. A separate 50,000-item edit excludes 21 matches and submits 49,979 operations across 79 manifests.

Run `npm run build` and `npm run test:browser` with isolated Playwright Chromium. Check the total by keyboard and touch, hidden-tab request counts, older APIs and connection changes. The browser fixture aborts admission and a later IndexedDB checkpoint, then opens another client and verifies identical operation IDs, scoped recovery, legacy delivery and Forget. The 65-second VP8 fixture contains 130 frames so the tests can observe playback time advancing. Exercise Space, URL renewal, denied autoplay, delayed signing, page arrows, partial history replay and oversized cancellation at both review sizes where applicable.

Run `npm run benchmark` for local filtering and `npm run test:stacks` for synthesized permissions. For an authorized read-only comparison, select the intended owner configuration as described in [operations](operations.md) and use `npx cdk diff --no-change-set`. Expect the Gallery code and exact listing policy. No deployment is part of these checks.
