# Fullscreen controls and gallery branding

## Why

A viewer could download originals but could not find the three-dot menu in fullscreen. The gallery also needed a recognizable identity that distinguishes the app from its publisher.

## What Changes

- Keep the menu clearly visible alongside Exit fullscreen for photos and videos. Preserve existing actions and download eligibility.
- Use a two-tone mark showing fingers holding a film negative in the header, browser tab and installed app.
- Link the publisher's font-sized icon and lowercase name together beneath the gallery title. Bundle the icon for offline and self-hosted use.
- Replace the stacked photos above “Your photo libraries” with the same film mark and add “powered by” before the linked publisher credit on this screen only.
- Include that asset in the existing website release lifecycle.

The initial proposal recorded existing local changes. The welcome screen extension was requested separately before implementation. Deployment requires owner approval.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `gallery-manager` makes the fullscreen controls distinguishable over media and individually operable.
- `gallery-client` defines the gallery mark and linked publisher credit in the offline shell.

## Impact

Only this repository's website, build, release cleanup, tests and changelog change. Both hosted and self-hosted galleries use the same assets. Owners incur ordinary storage and transfer for one additional small PNG. There are no new resources, dependencies, permissions, credentials or publisher trust requirements. The owner API, original delivery, catalogs and photo-copy remain unchanged.
