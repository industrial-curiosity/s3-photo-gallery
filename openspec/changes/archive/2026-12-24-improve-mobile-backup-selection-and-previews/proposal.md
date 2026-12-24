# Find camera media and understand missing previews

## Why

A phone can open a cloud photo picker without showing Camera or other local albums. After backup, the same generic preview warning can mean that the browser could not open a photo, obtain a video frame or draw a smaller image, leaving the user unsure whether the file was saved.

## What Changes

- Keep **Choose files** and **Back up files** as the two primary actions. Explain where to find albums and offer **Browse device files** when the default picker omits local folders.
- On supported Android installations, receive photos and videos from Gallery via **Share → S3 Gallery**. Use the sole saved library automatically or offer one button per destination. After any required unlock and all file checks, start eligible shared backups automatically. In-app pickers keep **Back up files**.
- Route explicit selections through the same library checks, dates, duplicate detection and resumable queue. Preserve choices on cancellation.
- Show the original's verified status independently of the thumbnail or viewer preview. Explain the known failure in plain language, offer a useful next step and preserve manual comparison guidance.
- Exclude automatic scanning, device deletion, album synchronization, native apps, server transcoding and changes to original verification.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `gallery-phone-backup` covers selection routes, handoff into a chosen library and recovery when previews fail.

## Impact

The gallery PWA, browser fixtures, operating guide and local verification procedures change. Existing owner keys, upload settings, library isolation, API contracts, storage, catalog and photo-copy remain unchanged. No new infrastructure, permissions, dependencies or recurring services. Normal backup costs and trust in the website publisher still apply.

Android file sharing uses a multipart POST addressed to the installed site. Use only a trusted installation. If the service worker misses the request, files may reach the website host before library selection even when that host rejects the request. In-app selection remains available independently.
