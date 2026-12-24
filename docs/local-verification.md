# Local gallery verification

The [AWS rehearsal](gallery-rehearsal.md) was a one-off. All routine tests use synthetic records, mock services or local CDK synthesis without AWS lookups.

- Run `npm run build`, `npm test` and `npm run test:stacks` to check compilation, bundled handlers, catalog fixtures, stale GSI hits, conflict and receipt replay, and all three infrastructure layouts. The stack check inspects the staged website for a single release tag, matching worker and entry files, publication order and disabled pruning.
- Run `npm run test:browser` after installing Playwright Chromium. This uses separate browser contexts at 1280 and 390 pixels, a loopback site and a mocked owner API. It covers the Offline screen and reconnect, per-library photo caching in two tabs, searchable albums, Back and Forward, thumbnail widths and pager ranges, update timing, independent library choices across tab reloads, Lock, cross-tab Forget, rejected credentials, identity changes, thumbnail and editor control positions, media type filtering and restoration, centered video length at all three sizes using a local 65-second WebM, keyboard dismissal, draft prompts, failed and concurrent moves, date changes, shared and partial labels, two-click removal, failed saves, partial retries, selection restoration during indexing, undo, numbered albums, local duplicate links, original viewing, fixed page sizes, cross-page selection and the absence of publisher requests while self-hosted.
- Run `npm run test:browser -- --measure` to add 20 desktop cold and warm single-preview trials and 20 cached page changes at each viewport width. The latter uses 50,000 synthetic items, 20 items per page and a small image preloaded into IndexedDB for the tested pages. It times Next through decoding the visible previews.
- Run `npm run benchmark` for a separate 50,000-item local indexing, search and transfer estimate.

Run `npm run test:browser -- --zoom-only` for the photo and video inspection checks alone. The full browser suite includes these checks. A marked photo and local WebM clips exercise wheel anchoring, the 1× and 10× limits, bounded dragging, cancellation, rotation, fullscreen and resize round trips. The checks also cover draft navigation, unavailable media and library isolation and count original requests during inspection.

In the editor and fullscreen, the browser checks verify that a quick mouse click on the video picture toggles playback exactly once at 1×, intermediate zoom and 10×. They cover the [click limits](gallery-design.md#manager-behavior-and-writes) of 300 ms and 5 CSS pixels, small pointer movements, holds, drags that reverse direction or reach an edge, and interrupted presses. Video checks also cover playing and paused zoom, fixed playback controls, keyboard access, touch reveal, replay, unavailable seeking, blocked playback and signed URL renewal.

## Password managers and reset

`npm run test:browser` fills the named username and password fields without typing events at 1280 and 390 pixels. It also checks that the endpoint is the only editable text candidate before the password and that Display name stays intact. It checks explicit submission, failed verification and storage writes, cancellation, offline recovery, competing tabs, key rotation, Lock and reopening. These checks use synthetic credentials and a mocked API.

An isolated comparison using Bitwarden’s [username selection](https://github.com/bitwarden/clients/blob/main/apps/browser/src/autofill/services/autofill.service.ts) and [inline field checks](https://github.com/bitwarden/clients/blob/main/apps/browser/src/autofill/services/inline-menu-field-qualification.service.ts) reproduced the previous Display name match. The revised form matched API endpoint and qualified both login fields for inline autofill. This exercised the matching methods with synthetic form details. To verify the complete extension, use a test profile and synthetic login, try both the inline menu and manual autofill, and confirm the display name is unchanged.

To check native autofill separately, use a fresh browser profile with sync off and a local gallery build on one loopback origin. Keep the same port throughout.

1. In the browser’s password manager, add a login for the **gallery origin**. Use `https://a.invalid` as the username and a synthetic key as the password.
2. Open the gallery and click **Display name**. Check that **API endpoint** and **Connector key** fill together, **Remember key** stays off and the form waits for **Open library**. Leave the form unsubmitted.
3. Add a second login for the same origin with `https://b.invalid` and a different synthetic key. Open a fresh tab and select the second login or prefill its endpoint before autofill. Check that the matching key fills. Record the browser version and whether each pair matched. Omit field values and screenshots of credentials.

In a clean Chromium 161.0.8219.4 profile both pairs saved through the native manager. An empty form defaulted to the first login. With the second endpoint prefilled on page load, Chromium supplied the matching second key. This check did not exercise the automatic save prompt or suggestion picker.

## Automatic updates and release retention

Run `npm run test:browser` to exercise failed installation and offline shell reopening, then simultaneous idle, editing and offline tabs. The test simulates one tab reporting offline while the others install the update. It holds a save open across the reload check and verifies the saved record and connection after reload.

Run `node --test test/releases.test.mjs test/client.test.mjs` for cooldowns, paginated cleanup, abandoned uploads, invalid manifests, stale requests and partial deletion errors. Run `npm run test:stacks` to check capture before publication, cleanup afterwards, scoped permissions and API-only isolation. For an authorized read-only comparison after building, run `npx cdk diff S3PhotoGalleryStack-prod-us --method=template --no-lookups --exclusively`. Review the retention resources before deployment. A template comparison does not exercise live deletion or publication.

## Navigation, dates and original downloads

Run `npm run test:browser` against the packaged shell. The synthetic snapshot advances between pointer down and release, changes page bounds and restores a deeper tab position. Checks compare the rendered IDs, selection anchor and both pagers. The test reloads offline and exercises one-sided dates, calendar cancellation, keyboard selection, invalid input and original-day filtering across a UTC boundary.

The same run opens thumbnail, editor and fullscreen menus in Library and Trash at 1280 × 850, 320 × 640 and 640 × 320. It checks clipping and hit targets across rotation. At 1× the fullscreen checks compare photo and video bounds with the viewport, verify aspect-ratio preservation and compare the displayed resolution with decoded dimensions. A separate mock HTTPS origin returns attachments. Chromium download events verify names and bytes for both media types. The checks cover retries, request headers, stale replies after switching libraries and connections without the capability.

Run `npm run test` to verify connector rejection, pinned signing, attachment names, expiry and unchanged viewing links. Run `npm run test:stacks` to rebuild and inspect the owner bundle and check the synthesized authorizer and S3 read scope. See [rollout and rollback](operations.md#roll-out-or-reverse-download-support) before using an owner account.

## Refresh, selection and Settings

Run `npm run test:browser` to open the packaged client against a delayed mock library. The test compares preview nodes, sources, request counts, focus and scroll before and after a snapshot. It changes the preview recipe, status and hash separately, fails a replacement and checks recovery after reordering. The manager fixture holds each pager across a worker response, cancels presses and rejects a pending recovery. It also selects across pages in both directions. Run `npm run test` for the 640-item boundary, frozen exclusions, reordering and restored selections.

The browser run checks the header, long labels, filters, active selection, both pagers and grid at 320, 390, 476, 640, 641, 768, 1024 and 1280 CSS pixels. Chromium runs with visible scrollbars. The checks measure page and card controls with a reserved 16-pixel scrollbar and a simulated overlay of the same width. It opens Settings offline, exercises failing storage, switches libraries and opens a simulated donation page without contacting the publisher.

The single-library check widens Chromium from 768 to 3840 CSS pixels at 100%, 108% and 150% page scale. It measures the menu against the visual viewport before any click, checks the open menu after resizing and panning, and verifies that the trigger, Settings and Lock receive pointer hits. It repeats the narrow layout at 390 pixels and 200% scale before restoring normal zoom.

### Playback checks on 20 December 2026

Chromium decoded audio from `test/fixtures/tone.webm` with sound enabled and started muted after the preference changed. The browser suite compared the native control strip before and after mouse movement at 1280 pixels and an emulated tap at 390 pixels. Controls appeared and hid during idle playback. At 640 × 320 the video received pointer hits along the control strip at all four rotations. After simulated autoplay denial, clicking or tapping native Play started unmuted playback in the editor and fullscreen.

For a device check, open a video with sound enabled, listen for audio, pause, seek and switch views. Confirm volume, mute and position survive. Move the pointer or tap to reveal controls, then let playback continue until they hide. With a mouse, quickly click the picture to pause and click again to resume. Repeat halfway through zooming in and at 10×. Drag while playing and paused and confirm playback stays in the same state. Check that the playback bar stays fixed and that seeking and mute work. Return to 1× and check native controls. Repeat with autoplay blocked and press Play. Check the muted preference after reload. Native timing and policy vary by browser. The automated checks cannot establish speaker output or physical phone behavior.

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

## Permanent deletion

Run `npm run build`, `npm run test`, `npm run test:stacks` and `npm run test:browser`. The suite uses synthetic catalog and version responses, local stacks and an isolated browser. Check normal connector access, rotation, revoked keys, a catalog without producer flags, writer lock contention, replay, partial errors, both version markers, concurrent Restore, mixed outcomes, same-hash re-import and a 50,000-item journal. Check filtered Empty Trash, cancellation and device recovery. Use the owner configuration for an authorized `npx cdk diff --method template --no-lookups`. Inspect scope for version listing and deletion and verify no bucket or table replacement.

### Owner check on the chosen library

The owner performs the live deletions. Deployment and live migration require explicit approval. Use the updated site and owner API with your usual connector. Stop any photo-copy writer that does not honor the lock and leave it stopped through cleanup and retries.

1. Open Trash and review the entire library, including files hidden by filters. Restore anything you intend to keep before testing Empty Trash. Note the intended file IDs and an unrelated active file for comparison.
2. Choose **Delete permanently** for one file. Check the library name and count, confirm and wait for one completed deletion.
3. Select two other files. Choose **Delete selected permanently**, verify the count is two, then confirm and wait for both to complete.
4. Choose **Empty Trash**. Confirm only if the count matches every remaining trashed file across all pages and filters. Wait for completion and check Trash on another connected tab or device.

After each step, use **Show versions** in S3 under the configured prefix and library. Check `media/<id>`, `thumbnails/v1/<id>/320.webp` and `thumbnails/v1/<id>/1280.webp` for each deleted ID. No version or delete marker should remain. Verify the unrelated active file is unchanged. If anything is pending or blocked, check **Deletion** and resolve the failure before **Retry cleanup**. A disappearing gallery card alone does not verify storage cleanup.

## Phone backup acceptance

Run `node --test test/uploads.test.mjs test/phone-media.test.mjs` for synthetic storage, publication, shared settings and bounded hashes. Run `npm run test:browser -- --phone-only` for a narrow Chromium queue exercise. Run the full browser suite for codec, release and large-library checks. These tests use synthetic storage and do not prove real IAM or device behavior.

The focused browser test checks an estimated file modification time at mobile width, reselects identical bytes under a dated filename at desktop width and checks the original timestamp in the catalog and editor. It also checks manual entry when a file has no usable date.

1. With explicit owner authorization deploy an isolated test library following [Phone backup](operations.md#phone-backup). Record account alias, region, release, device model, OS and browser versions. Do not record keys, URLs, real filenames or private photos.
2. On iPhone and Android compare the browser and installed PWA separately. Use disposable camera images, edits, paired media, cloud-optimized assets and a video over 100 MiB. Record selected size and digest against a known unmodified export. Check unsupported codecs, orientation and missing components. Keep all device and synced media intact.
3. Select files twice, change bytes under the same filename and try duplicate names for identical bytes. Pause mid-transfer, suspend the app, restart, reselect and resume. Verify exact original bytes from a second device. Check that Trash requires explicit restoration. Confirm **Choose files** checks automatically, **Back up files** uploads the checked subset and results remain in place. Filter the gallery to hide the upload and verify **View in gallery** opens the correct file. Confirm closing the viewer returns to the list. Open **Free up space** and return from another app to check invalidation. Verify **Check backups again** refreshes access and previous activity cannot authorize cleanup. Simulate manual removal by omitting a test file from a new selection.
4. In the isolated library exercise missing configuration, a stale producer save, a stale PWA save and lossless output. Verify the next job uses the latest saved settings and earlier slots remain intact. Test interrupted completion, key revocation, rollback and retained objects. Record observed results separately from mocked checks. Do not migrate shared data or test deletion on personal media.

For each phone, compare the JPEG, HEIC, MP4 and MOV dates in the source library, the exported file, the backup row and a second gallery session. Include a local timestamp without a zone, an explicit offset crossing a UTC day boundary, a video with only a movie header date and a file with only a modification time. Record any picker conversion. Change the device time zone and resume an interrupted transfer. Verify the original clock reading, date source, day filter and ordering. Correct an estimate with **Edit date**, reselect the file and confirm the correction survives.

## Physical mobile backup acceptance

Use disposable media and a test library with uploads enabled. Do not deploy this
change to a live library for testing without explicit owner approval. Record OS,
browser version, installed or browser mode, picker/provider shown, and pass/fail
for every case; desktop emulation is separate evidence.

1. On Android Chrome and iPhone Safari, in both browser and installed mode, open
   Phone backup. Choose Camera media and a second album through Choose files.
   Try Browse device files with DCIM/Camera or Pictures on Android and saved
   copies in Files on iPhone. Record unavailable routes rather than assuming
   every device exposes them. Provider exports may convert bytes.
2. Select a photo, video, duplicate, document and unavailable cloud file. Check
   individual results, cancel a subsequent picker and select the same file
   again. Close or lock while a picker is open; its late result must be ignored.
3. On a trusted Android installation, share disposable Gallery media to S3
   Gallery. With one saved library, expect no selection. With several, tap one
   library button. Unlock only if prompted. Confirm the entire batch is checked
   before eligible uploads begin automatically. Repeat with duplicates and an
   unsupported file. In-app pickers still wait for **Back up files**.
   Leave a second gallery window open during a share. Close Phone backup
   after the upload finishes. Confirm the gallery displays photos and reloads
   without a warning. Edit a title without saving and confirm that reloading
   now warns about unsaved changes. Cancel the reload and discard the draft.
   Try two shares, dismissal, offline receipt, locked libraries, uploads disabled
   and backup already open in another tab. Keep existing queue work intact.
4. Back up a file whose previews cannot be rendered on that phone. Confirm the
   original is Backed up independently, read the missing-slot explanation,
   open the original and compare it with the source. Keep uncertain sources.
   Retry previews, reopen and reselect identical bytes; verify the original date
   and ready preview remain unchanged. Repeat in a second library to check
   warnings do not cross destinations.
5. If S3 Gallery is absent from Share, use either in-app chooser. Record this as
   OS registration behavior, separately from application failures. Do not send
   private files to diagnose registration. Report the case, expected/actual
   result and versions without credentials or private filenames.

Physical results for this change are pending manual execution by the owner.
