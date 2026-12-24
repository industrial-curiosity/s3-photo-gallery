# Phone backup verification

## Local results on 23 December 2026

The [API tests](../../../../test/uploads.test.mjs) use synthetic DynamoDB and S3 responses. A local SDK signature check uses disposable credentials. The [browser workflow](../../../../tools/browser-backup.mjs) connects the built PWA to the real API handler with those storage adapters. The [media checks](../../../../tools/browser-phone-media.mjs) exercise the built worker and browser codecs. The tests do not contact an owner library or delete phone media.

| Check | Outcome and measured elapsed time |
| --- | --- |
| [Operator setup](../../../../test/gallery-api.test.mjs) | 13 passed in 19.52 s. The three refined CORS cases passed in 5.91 s. |
| [Media tests](../../../../test/phone-media.test.mjs) | Four passed in 424 ms. Expanded coverage passed five in 281 ms. Focused lint passed. |
| Chromium codec checks | The sandbox blocked launch after 0.8 s. Isolated reruns passed in 1.12 s and 1.13 s. |
| [API and publication](../../../../test/uploads.test.mjs) | The first run found uncollected part records in 156 ms. After correcting the cleanup cursor, six tests passed in 141 ms. Expanded runs passed eight in 362 ms, eight in 351 ms and ten in 333 ms. The final suite includes 12 upload tests. |
| Build | An early lint failure in 1.685 s exposed unsupported import attributes in test fixtures. After using the established JSON loader, runs passed in 2.723 s, 2.593 s and 2.920 s. |
| [Stack verification](../../../../tools/check-stacks.mjs) | The first run stopped at filename regex lint in 1.653 s. The sandbox blocked the tsx socket in 4.135 s. The next run caught an assumption about grouped IAM actions. Corrected assertions passed twice, most recently in 6.625 s. Site, API, combined, upload-enabled and fresh storage layouts passed. |
| Full Jest and Node suites | One Jest and 128 Node tests passed in 21.945 s. The final run passed one Jest and 132 Node tests in 21.506 s, with no skips. |
| Phone workflow | The first run timed out waiting for selection after 8 s. Waiting for an enabled picker fixed the fixture. A focused rerun passed. The final focused run including a delayed PUT and automatic reload passed in 3.626 s. |
| [Browser regression suite](../../../../tools/browser-check.mjs) | The initial full run found a hidden menu control on disabled deployments. Creating the control only on supported APIs fixed it. Both full reruns passed at 1280 and 390 px, including the large gallery, settings conflict, queue recovery and codec checks. The last full run took 107.34 s. |
| Owner stack | Local family synthesis passed twice, most recently in 2.574 s. The earlier configuration omitted uploads and creates no storage resources. Template-only diff could not obtain AWS credentials. The default SSO session was expired on repeated identity checks. |

Elapsed times come from runner logs where available. The first focused browser timeout is the assertion timeout. Unmeasured runs have no inferred duration.

## Single-screen backup revision

The first local build and focused browser check took 13.699 s and timed out waiting for the image. The gallery had not indexed the newly published record. The viewer now merges the fetched record without advancing the sync checkpoint. The build and focused rerun passed in 6.313 s. A 390 px screenshot review covered selection and completion.

The revised tests cover the native chooser, mixed valid and invalid files, private worker errors, duplicate content, interrupted transfers, resume after reselection, successful and existing backups, viewing the exact 512 px fixture even with an empty index, returning to the list and keeping previous activity out of cleanup. The access check runs on opening the guide. Switching away clears confirmation.

The build and full Chromium suite passed in 113.73 s. One Jest and 133 Node tests passed in 22.064 s. Stack tests passed in 8.734 s. Family synthesis passed in 3.748 s and the read-only template comparison in 4.140 s found no differences. The configured API has uploads enabled, one explicit CORS origin and no new storage or background resources. The website ships separately. The stack tests checked release assets, retained storage and enabled and disabled layouts.

Final review found that the last unchecked file could become selected again when other transfers started. A regression test now checks that it stays unchecked and the submit button remains disabled. After the fix all 134 unit tests passed in 24.166 s. The combined build, stack and full browser rerun passed at 1280 and 390 px in 118.21 s.

## Required backup timestamps

The earlier results predate this revision. The following checks used synthetic files and local storage adapters except for the read-only owner template comparison.

| Check | Coverage and outcome |
| --- | --- |
| [Media inspection](../../../../test/phone-media.test.mjs) | Ten tests passed in 291 ms. With the additional malformed subsecond case, all ten passed in Pacific/Honolulu and Pacific/Kiritimati in 320 ms and 289 ms. They cover local and offset-bearing EXIF, QuickTime metadata, both movie header versions, invalid dates, camera filenames and picker modification time. |
| [API and catalog](../../../../test/uploads.test.mjs) | Seventeen tests passed in 377 ms. Checks include admission, replay, claimed legacy recovery with the same verified bytes, UTC ordering across midnight, original-day filtering, a second owner session, stale source details, manual corrections and preview repair. |
| [Browser workflow](../../../../tools/browser-backup.mjs) | The focused Chromium run passed in 4.998 s. It checked a fixed modification timestamp, a filename estimate, recovery after restart with renamed bytes, the gallery editor, a duplicate and manual entry. |
| Unit suites | One Jest and 142 Node tests passed in 22.581 s without skips. |
| Build, stack and browser regression suites | Passed together in 118.93 s, including lint, TypeScript, enabled and disabled layouts, the 33-file release plus worker, legacy upload repair after site storage loss, a mixed batch awaiting manual entry, and the 50,000-item gallery at 1280 and 390 px. |
| Family API | Synthesis took 3.925 s. The read-only template comparison took 4.189 s and identified only the Gallery Lambda code asset. No change to permissions, storage, CORS or background infrastructure. Publish the API before the matching site. |

## External acceptance

No connected test phones were available. No deployment or migration was authorized or performed. Follow [phone acceptance](../../../../docs/local-verification.md#phone-backup-acceptance) on physical iPhone and Android devices and a separately authorized disposable library. Archived on 24 December 2026 with owner agreement to leave tasks 7.4 and 7.5 open. The producer implementation of conditional initialization remains in the [photo-copy handover](../../../../docs/photo-copy-handover.md#shared-thumbnail-settings).
