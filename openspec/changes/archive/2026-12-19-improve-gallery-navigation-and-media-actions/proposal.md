# Improve gallery navigation and media actions

## Why

A partial library refresh can undo a page change while a migration is running. Users also have to find the same month twice, lack a named download action and can lose sight of the fullscreen menu.

An empty status area took roughly half the fullscreen viewer's height. Even when the original loaded, its small display made it hard to judge resolution without downloading the file.

Old tabs can ignore updates indefinitely, while every deployment leaves more releases in the website bucket.

## What Changes

- Keep deliberate page changes through refreshes while preserving tab restoration on startup.
- Start either empty date picker on the opposite endpoint. Keep open-ended searches intact until the user chooses a day.
- Add an accessible Download original icon to thumbnail, editor and fullscreen menus. Suggest a filename such as `20240315 Sunset.jpg` using the saved capture day and title.
- Keep every menu action visible and reachable on narrow and short screens.
- Fit the entire original photo or video to the browser viewport and show its decoded pixel dimensions in fullscreen.
- Automatically update safe online tabs and keep only the two most recently published website releases.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `gallery-manager` gains navigation guarantees during sync, linked date picker focus, visible item actions and fullscreen sizing and resolution guarantees.
- `gallery-client` gains direct downloads and mandatory safe updates.
- `gallery-access` gains deployment-time website release retention.

## Impact

Only s3-photo-gallery changes. Owners update the API and site independently. The existing owner Lambda signs private S3 reads using the existing catalog and connector. Each download incurs normal API, catalog read, S3 GET and possible transfer charges. Website stacks add two deployment steps sharing a Lambda handler and CDK provider, with generated roles for invocation, logs and scoped website S3 access. Deployment incurs Lambda, request and log charges. No timer, media access, new publisher trust or storage migration is required.

Uploads, bulk export, transcoding, changes to the migration writer and changes to the saved capture timestamps are outside this change.
