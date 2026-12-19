# Private original downloads

## ADDED Requirements

### Requirement: Signed original attachment

The owner API SHALL advertise download-original and sign a short-lived attachment GET for one validated original in the authenticated, pinned library. The client SHALL hand it directly to the browser on explicit request and keep viewing URLs independent.

#### Scenario: Named attachment across a UTC day boundary

- **WHEN** an item named IMG_1.jpg has saved title Sunset and capture time 2024-03-15T00:15:00+02:00
- **THEN** the download suggests `20240315 Sunset.jpg` and contains the unchanged original bytes while Open original remains inline-capable

#### Scenario: Missing metadata and repeated extensions

- **WHEN** an undated item has an empty title and original name clip.mov or a dated item has title Holiday.MP4 and source movie.mp4
- **THEN** the first suggests `clip.mov` and the second suggests the capture day followed by a space and `Holiday.mp4`

#### Scenario: Unsafe or international titles

- **WHEN** a title contains non-ASCII letters, path separators or control characters
- **THEN** the attachment provides a safe single filename with Unicode letters preserved and no injected header or path

#### Scenario: Wrong binding or forged target

- **WHEN** a request lacks authorization, supplies a mismatched or missing pin, names an ID absent from this library or provides a custom path or filename
- **THEN** the API rejects it without issuing any signed URL

#### Scenario: Retry and connection changes

- **WHEN** signing fails and the user retries
- **THEN** the gallery reports the failure without losing edits, requests a fresh link and ignores any reply from a disconnected library

#### Scenario: Older API

- **WHEN** the connected API lacks download-original
- **THEN** the gallery omits Download original and preserves viewing and existing actions

## MODIFIED Requirements

### Requirement: Release frequency

The gallery SHALL request the current entry on online navigation, register the stable worker on launch and check for updates when returning to a visible online tab or reconnecting. Visible tabs SHALL share one periodic check every six hours and coalesce repeated resume attempts within 30 seconds, independently of library synchronization.

#### Scenario: Reload after a deployment

- **WHEN** a user reloads during the background interval
- **THEN** the new page and its matching assets load together and saved connections and site trust remain available

#### Scenario: A background check fails

- **WHEN** a visible online tab reserves an attempt and the worker update fails
- **THEN** the current release stays available, the client reports the failure and repeated reconnects within 30 seconds do not trigger a retry storm

#### Scenario: Two online tabs resume together

- **WHEN** two online tabs resume together after the cooldown or become due for a periodic check
- **THEN** only one tab initiates the shared check

#### Scenario: Returning before the periodic check

- **WHEN** a user returns to an online tab one minute after the last attempt
- **THEN** it checks for a new release without waiting six hours

### Requirement: Activation

The gallery SHALL automatically activate a complete installed release and reload each outdated online tab as soon as it is visible and safe. It SHALL preserve unsaved work, connector settings, site trust and library state. Matching builds SHALL continue without a reload. The user SHALL need no refresh action.

#### Scenario: An update arrives during a draft or batch

- **WHEN** an update arrives during a draft, save or interrupted batch
- **THEN** the tab indicates that an update is pending, preserves the work and reloads automatically after the user resolves the draft and the operation finishes

#### Scenario: Another tab activates a new worker

- **WHEN** another tab activates a different release
- **THEN** each visible idle tab on an older build reloads once, busy tabs wait independently and matching tabs stay open

#### Scenario: Offline or hidden tab

- **WHEN** an outdated tab is offline or hidden
- **THEN** it keeps its current work and applies the ready update when visible, online and safe

#### Scenario: Incomplete installation

- **WHEN** a required shell asset fails to load
- **THEN** no automatic reload occurs and the previous complete shell remains available offline
