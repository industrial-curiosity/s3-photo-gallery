# Mobile backup implementation tasks

## 1. Select local media

- [x] 1.1 Add album guidance and accessible Browse device files beside the existing two primary actions. Keep the filtered chooser and add the unrestricted multiple input.
- [x] 1.2 Route both inputs through one session-bound selection handler. Cover cancellation, repeated selection, unsupported documents, inaccessible files, mixed media, timestamps, deduplication and late results after a switch or lock in tools/browser-backup.mjs.

## 2. Explain preview results

- [x] 2.1 Classify failures in phone-media.mjs and phone-transfer.mjs without losing cancellation or first-frame fallback. Exercise media rejection, timeout, canvas, WebP, settings and upload failures in tools/browser-phone-media.mjs and backup fixtures.
- [x] 2.2 Store safe reasons per missing slot in the scoped queue. Render current verification first, group matching reasons and show actionable recovery. Cover legacy history, partial success, recheck, offline state and original comparison.
- [x] 2.3 Exercise preview retry with and without reselection. Assert unchanged original bytes, date and ready slots, no repeated original transfer, no stale warning and no cross-library leakage.

## 3. Receive Android shares

- [x] 3.1 Add the manifest entry and local worker POST handler together. Verify absolute action resolution in the built release, multipart validation, no network forwarding under interception, invalid input handling and unchanged offline GET behavior.
- [x] 3.2 Implement single-use handoff and early window receipt. Test concurrent batches, expiration, replay, wrong client, worker replacement, dismissal and no persisted unassigned bytes or logged file details.
- [x] 3.3 Connect automatic single-library routing and one-tap multi-library selection to existing onboarding, unlock, upload capability, tab ownership and update deferral. Verify no checks before resolution, automatic shared uploads after all checks, rejection of cross-site forms, manual picker submission, queue preservation and cleanup on lock or Forget.
- [x] 3.4 Exercise fresh and upgraded shells in browser fixtures using disposable multipart navigations. Include lost handoff, offline recovery, unsupported registration and rollback with a stale share target. Observe requests at the test host and owner API separately.

## 4. Documentation and verification

- [x] 4.1 Update docs/operations.md with picker paths, trusted installation guidance, possible host exposure before library selection, preview remedies and rollback. Record worker isolation in docs/gallery-design.md and extend docs/local-verification.md with the device matrix.
- [x] 4.2 Run npm run build, npm run test, npm run test:stacks and npm run test:browser. Check both viewport sizes, keyboard navigation, status announcements and release packaging.
- [ ] 4.3 On physical Android and iPhone, exercise Camera and another album, local folders and provider exports in browsers and installed apps. Verify Android Gallery sharing, original comparison and preview recovery with disposable media. Record actual OS and browser behavior separately from emulation. Obtain explicit owner approval before any deployment or live migration.

## Verification ownership and coverage

The owner will perform task 4.3 manually using
[the physical acceptance checklist](../../../../docs/local-verification.md#physical-mobile-backup-acceptance).
Do not treat desktop emulation as physical-device evidence. No deployment or live
migration has been authorized or performed by this change.

Automated coverage map:

- Picker entry, mixed photo/video and invalid/valid files, inaccessible-file
  rejection, cancellation, repeated selection, timestamps and duplicates: `tools/browser-backup.mjs`.
- Retired input results after close/reopen and lock: `tools/browser-backup.mjs`.
- Image opening, video rejection/timeout/dimensions, abort, drawing, invalid
  settings, WebP validation and valid photo/video rendering:
  `tools/browser-phone-media.mjs`.
- Partial preview success, retry without reselection, reopen/reselection,
  preserved original bytes/date and ready thumbnail, publication failure and
  resolved warnings:
  `tools/browser-backup.mjs` plus the existing upload publication tests.
- Worker multipart validation, wrong recipient/origin/path/client type,
  independent batches, replay, expiry, replacement and manifest root action:
  `test/shared-media.test.mjs`.
- Built manifest, actual multipart navigation, no intercepted host POST,
  no owner API request before destination resolution, dismissal, lost token, offline
  receipt, rollback with a stale share target, upgraded worker and deliberate
  missed-worker host exposure:
  `tools/browser-shared-media.mjs` through `tools/browser-check.mjs`.
- Existing tab contention, resume, update deferral, original comparison and
  Forget cleanup: `tools/browser-backup.mjs`.

Evidence before the automatic share update:

- `npm run build`: passed, including final lint, TypeScript and release packaging.
- `npm run test`: passed, 145 Node tests (23.217 seconds) and 1 Jest test (0.199 seconds).
- `npm run test:stacks`: passed publisher/release checks and site, API, combined,
  enabled and fresh configuration syntheses.
- `npm run test:browser`: passed the complete suite in 111 seconds, including
  phone backup at 390/1280 px, connector reset at both sizes, media inspection,
  and the gallery at both sizes. Later test-only additions for rollback,
  upgrade, inaccessible and mixed files, locked picker results and publication
  failure each passed through focused `--phone-only` reruns at both sizes.
- `npx cdk synth --quiet`: passed for the checked-in production configuration.
- `npx cdk diff 'S3PhotoGalleryStack*' --no-change-set`: passed. Certificate stack
  unchanged; website differences are static asset/release bundles and release
  retention tags. No infrastructure resources, permissions or services added.
- `git diff --check`: passed. No deployment, migration or project commit made.

Earlier diagnostic runs (resolved): the first build found missing globalThis
qualifiers in the new test fixture; its corrected rerun passed. Early share
checks timed out because the production page blocks form submissions through
CSP; a disposable test page fixed the fixture without changing production CSP.
One browser launch and one diff attempt hit sandbox IPC/listen restrictions;
the same scoped checks passed with approved execution. A first broad browser
run timed out on a mobile gallery checkbox while another check shared its build
output; the isolated mobile rerun and subsequent complete serial run passed.
Focused recovery extensions exposed a real oldest-history lookup bug (fixed by
using the latest matching preview history), then stale Backed up expectations
after reselection (corrected to Already backed up). Initial adoption fixtures
omitted explicit destination selection; corrected fixtures now choose it before
unlock and assert no duplicate upload. Diagnostic retries also captured those
same fixture failures before correction. Early runs did not record total elapsed
wall time; no estimated timings are presented as measured results.

The owner approved archival on 2026-12-24 with task 4.3 still open. Android
sharing and automatic backup worked on the owner's phone. The full device
matrix and the gallery reopening fix still need physical verification.

### Follow-up on device testing

The owner confirmed Android sharing now opens the gallery. The previous flow
still required redundant destination, open and upload actions. The new flow
resolves one saved library directly and offers one button per destination for
multiple libraries. The owner will test this revised flow on physical devices.
The older registration problem is resolved. Do not repeat uninstall or update
steps to test the new flow.

### Automatic shared backup verification

- Strict OpenSpec validation passed (0.26 s). The four worker tests passed
  (0.14 s), including refusal of cross-origin web submissions.
- Focused phone browser checks at 390 and 1280 px passed (13.2 s), then passed
  again with locked and first-connection coverage (14.0 s). The fixture checks
  actual stored bytes by content ID, a single admission after all mixed batch
  checks, zero taps with available credentials and one tap with two libraries.
- The build and stack checks passed (8.7 s), as did Jest and 146 Node tests
  (21.7 s for Node). Production synthesis passed (4.1 s). Read-only diff
  showed only website assets and release tags (6.3 s).
- The first full browser run passed phone backup, connector reset and media
  inspection, then failed the masthead reachability check on an intentionally
  hidden install button. The assertion now excludes only that hidden control.
  The original run's full duration was not captured. The documented zoom
  filter passed media inspection (over 20 s). A temporary focused run of the
  separate gallery refresh and zoom checks passed (6.2 s). The original filter
  behavior is preserved.
- Full browser rerun passed at 1280 and 390 px (116 s wall time), including
  automatic shared backup, manual selection, gallery layout and media inspection.

### Gallery reopening after shared backup

The two-window test reproduced a blocked gallery after a successful share.
The full browser suite passed after the fix, including reopening with a busy
edit lock, showing online previews during delayed recovery, restoring the
cached index and warning on an edited draft. Build, stack checks, Jest, 146
Node tests and synthesis passed. The deployment preview showed only website
assets and release tags.
