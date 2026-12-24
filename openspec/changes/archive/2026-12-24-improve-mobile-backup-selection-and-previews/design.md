# Mobile selection and preview design

## Context

The [current chooser](../../../../static-website/index.html) hints at image and video types. The [Android picker](https://support.google.com/android/answer/13356023?hl=en) controls available albums. Camera files may also be accessible through a file manager. The website cannot enumerate Photos albums, force a provider or detect all conversions.

The [media renderer](../../../../static-website/phone-media.mjs) maps several failures to one string. In desktop Chromium, a synthetic HEVC MP4 rejected by the media element and a simulated canvas failure on a valid JPEG both produced it. Neither result identifies the cause on a particular phone. The [transfer path](../../../../static-website/phone-transfer.mjs) prepares preview bytes before requesting a preview job, so a server log cannot explain a local rendering failure.

## Goals / Non-Goals

Make local selection discoverable and show what was saved and how to recover. Preserve the existing two-step in-app picker backup, foreground queue, restoration and guided comparison. Do not infer album membership, request blanket photo access, add codecs, send diagnostics or change the owner API.

## Decisions

### Keep native choices in one workflow

Retain the media-filtered multiple input and add a second multiple file input without an accept filter or capture hint. Trigger it directly from a secondary text button. This works with the existing HTML picker model without requiring directory permissions or a browser-specific file system API. Give short inline guidance for Albums in Photo Library, Android storage such as DCIM/Camera or Pictures, and Files on iPhone for saved copies. A browser can show the same chooser twice. In that case explain how to save a copy to Files and warn that an export can change bytes.

Use the same [backup controller](../../../../static-website/phone-backup.mjs) for both. Scope each launch to the dialog and authenticated connector, catalog and generation. Retire the input on teardown so a delayed event cannot enter a reopened dialog. Snapshot the files and reset the input. Ignore empty results. Disable both entry points during checks or active transfer. Keep replacement of the current selection on successful choice, preserve queued work, validate each file through the worker, reconcile by content ID and start new uploads only on Back up files.

### Explain the failure the device actually observed

Keep original transfer and current library verification authoritative. Preserve aborts and the first usable frame if seeking fails. Separate image open, video loading timeout, media rejection, missing dimensions, drawing, WebP creation or validation, settings and preview publication. Use stage-specific allowlisted reasons in the existing local item keyed by preview slot. Keep raw errors, URLs and paths out of messages and storage. No additional server fields. Collapse identical causes, retain distinct ones and clear only slots now ready. On recovery tolerate old string-only items and unknown reasons.

For example, show “Backed up. This phone couldn’t open the video to make a thumbnail. Open the saved video to compare it. Keep the source until you’ve checked it.” For timeout suggest retry, for settings link to Shared thumbnails, for a failed transfer suggest reconnecting. For an unknown failure say which preview is missing. Preserve the actual verification state if it changes. Reuse Retry previews with matching local bytes or guide reselection, reconcile missing slots against current records, and keep manual comparison separate from repair.

### Receive Gallery shares in the installed window

Use [Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target) in the existing versioned app manifest with absolute action /share-media, POST, multipart/form-data and a files field accepting image/* and video/*. Keep start URL, identity and scope unchanged. The OS registers supported installations, with no Google Photos API, account integration or per-owner registration. This is site-wide and can also appear on other supporting platforms. Explain the trust risk before recommending Share. Installation is unnecessary for either in-app route.

Intercept same-origin POSTs for this exact path synchronously in the [worker](../../../../static-website/sw.mjs) before its GET filter. Handle rejected or malformed input locally, never forward the request or cache its body. Accept navigation file parts only, discard unrelated fields and never fetch supplied links. Treat forms as untrusted even on a valid install. Reject empty or malformed batches with a local recovery page. Send unsupported individual files through normal validation. Leave unrelated requests alone.

Return a 303 to the root with a cryptographically random single-use fragment to avoid POST resubmission. Keep a short-lived map of batches in worker memory, extend the event through handoff with waitUntil and release unclaimed entries after 60 seconds. The receiving app claims once at startup before router or session restoration, removes the fragment immediately with replaceState and uses a MessageChannel to receive structured-cloned files. Verify a same-origin root window, consume the token atomically and never broadcast. No filenames, file bytes or library identity in URLs, logs, IndexedDB or caches during handoff. Distinct deliveries get distinct tokens. Expiration, a worker restart, a lost reply, replay or an unknown token yields a visible request to share again or choose files. Never replay a POST to recover. The timeout bounds delivery only. After receipt the window holds the files while the user decides.

Treat an OS share as permission to back up that batch. Reject cross-site form submissions before handoff. Resolve a single saved destination directly. With several, show a dedicated page with one button per library and dismissal. With none, continue through setup. Start the connection with available credentials or require the missing unlock. Only after every file has been checked, automatically queue eligible missing content once. Preserve other jobs and keep manual picker submission explicit. Reuse the [app connection flow](../../../../static-website/app.mjs), including unlock, first connection, capability checks and the backup tab lock. Keep the batch unassigned on connection failure, offline use or disabled uploads. Offer another destination or dismissal. Never displace another tab's work. After destination resolution and authorization open Phone backup and pass the files once to the shared selection path. Preserve queued work. Drop unassigned references on dismissal or page loss and invalidate assigned work on lock, Forget or destination change. Defer automatic updates through the existing busy check during handoff and review. Persist normal scoped queue metadata only after adoption. Reopening may require reselection. A repeated share is a new review and uses existing duplicate checks.

## Risks / Trade-offs

The general picker can return arbitrary documents. Keep the worker's media validation and isolate invalid files. Album visibility and original fidelity vary even on the same OS. Physical acceptance needs disposable samples in Camera and a second album. Desktop emulation can verify the app's behavior around a chooser but cannot establish which providers a phone exposes.

A multipart navigation may reach the website host before the app opens when interception is missing. Static POST rejection cannot prevent that exposure. Use Share only with a trusted host. In-app selection avoids this extra POST. Large shares may exhaust browser memory or lose access to provider files. Recover by picking files directly or sharing fewer at once, without a gallery size ceiling or disk staging.

## Migration Plan

Ship through the existing static release mechanism. Verify the built manifest, worker and cached shell together. Android users open the updated site and install it if needed, then choose media in Gallery and share to S3 Gallery. OS registration can lag a manifest update. Keep the in-app routes visible if Share is absent. No owner API version increase, data migration or producer changes.

For rollback remove the manifest declaration while retaining a worker handler that locally rejects stale shares with in-app instructions. An immediate rollback to a pre-handler build restores the network exposure for stale registrations. Warn operators and users to avoid Share in that case. Restored clients can ignore optional local reason fields and recheck current slot availability.
