# Implement library storage usage

## 1. Owner API and permissions

- [x] 1.1 Extend the Gallery role in lib/s3-photo-gallery-stack.ts with an exact two-prefix ListBucket condition. Preserve the existing deployment layouts and configuration.
- [x] 1.2 Add capability discovery and authenticated summary read and advance routes in handlers/gallery. Enforce identity, reject caller-controlled scope and expose only aggregate state.
- [x] 1.3 Implement the versioned DynamoDB summary, expiring conditional lease, bounded two-prefix listing, checkpoint recovery, shared retry delay and atomic publication after binding validation.

## 2. Gallery client

- [x] 2.1 Connect storage discovery to the existing app session and reconnect flow. Use the scoped local cache when enabled, clear it on Forget and protect against stale responses and cross-tab overwrites.
- [x] 2.2 Drive due requests and continuations from visible online sessions. Stop on hide, lock, switch or disconnect. Handle concurrent viewers, unsupported APIs, failed requests and offline startup independently of browsing.
- [x] 2.3 Derive marked estimates from comparable complete sync states, deduplicate by ID and sequence and reconcile on new measurements. Preserve Trash, incomplete indexing and gap recovery semantics.
- [x] 2.4 Add the responsive header total, accessible breakdown, age and retry status. Implement continuous fading with high-contrast interaction and forced-color support.

## 3. Documentation

- [x] 3.1 Update docs/operations.md with scope, costs, timing, estimate limits, troubleshooting, compatibility, API-first rollout and rollback.
- [x] 3.2 Record the derived row and request flow in docs/gallery-design.md and extend docs/local-verification.md with reproducible synthetic checks.

## 4. Verification

- [x] 4.1 Extend stack and API tests for prefix isolation, generation replacement, denied access, empty and malformed pages, 50,000 originals plus 100,000 previews, stale leases, interrupted delivery, retry backoff and concurrent requests. Assert no partial publication or catalog writes.
- [x] 4.2 Use controlled clocks in client tests for fresh reuse, two-minute black, midpoint interpolation, expiry at 15 minutes, offline aging and recovery. Cover additions, missing averages, thumbnail backfill, confirmed removals, Trash, replay, sync gaps and reconciliation.
- [x] 4.3 Extend tools/browser-check.mjs for desktop and mobile, keyboard and touch access, two tabs, switching, Lock, Forget, cache disabled, old APIs and zero refresh calls while hidden. Run npm run test:browser with isolated Playwright Chromium.
- [x] 4.4 Run npm run build, npm run test, npm run test:stacks and npx cdk synth. Review npx cdk diff with the intended owner stack and authorized read access. Confirm the scoped grant and absence of new resources or schedules.
- [x] 4.5 Require explicit owner approval before any deployment or live migration. For an approved rollout, compare an isolated library with known object sizes, verify shared cache reuse and confirm refresh stops without viewers.

## Verification evidence

The owner fixture counted 50,000 originals and 100,000 thumbnails. Client clock and Chromium checks passed at 1280 and 390 pixels. Build, unit tests, stack layouts and owner synthesis passed. The read-only family stack diff showed only Gallery Lambda code and the two-prefix listing grant. No deployment or migration was requested. Live comparison remains conditional on rollout approval.
