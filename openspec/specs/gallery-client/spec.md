# gallery-client Specification

## Purpose
Define installation, release updates, offline preview caching and private media delivery in the gallery browser client.
## Requirements
### Requirement: Installable shell

The gallery SHALL precache a complete versioned PWA with manifest, icons and visible UTC YYMMDD.HHmm build stamp.

#### Scenario: Installation of an upgrade fails midway

- **WHEN** installation of an upgrade fails midway
- **THEN** the previous complete shell still opens offline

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

### Requirement: Private previews

The gallery SHALL cache verified 320 and 1280 renditions in bounded connector-specific IndexedDB storage and prioritize visible items.

#### Scenario: A cached grid is revisited on a slow connection

- **WHEN** a cached grid is revisited on a slow connection
- **THEN** cached preview artwork displays without new preview signatures and missing artwork never triggers original downloads. Visible video length lookups are independent of preview availability

### Requirement: Original delivery

The gallery SHALL issue short-lived signed GETs only for validated IDs and variants and support ranged video playback.

#### Scenario: A playback URL expires during a seek

- **WHEN** a playback URL expires during a seek
- **THEN** the client requests renewed authorization without exposing its API key to S3 or caching signed URLs in the shell

### Requirement: Shell and media isolation

The client SHALL keep release assets separate from authenticated calls and private media, preserve older release discovery and scope offline metadata and verified previews to connector, catalog and generation.

#### Scenario: Cached library reopens offline

- **WHEN** a user unlocks a cached encrypted connection offline
- **THEN** cached data remains browsable, cloud saves require connectivity and cached thumbnails need no new signature

#### Scenario: Preview verification or storage fails

- **WHEN** a preview checksum fails or device space runs short
- **THEN** corrupt bytes never enter the preview cache, least recently used previews are eligible for eviction and browsing can continue without persisting new data

#### Scenario: A stale client requests a fresh entry

- **WHEN** the user loads the same site with a refresh query during an upgrade
- **THEN** the shell cache does not intercept the query and connection data and publisher trust survive the update

### Requirement: Original viewing

The gallery SHALL request the signed original for an opened image or video in both editor and fullscreen, independently of preview readiness, and render grid artwork from small previews. For visible videos only, the gallery MAY request signed video metadata online to determine length.

#### Scenario: Looking up a duration

- **WHEN** a visible video lacks a known length
- **THEN** the gallery limits concurrent metadata loads, releases them when cards leave view and reuses successful lengths for the open library without persisting signed URLs

#### Scenario: Metadata unavailable

- **WHEN** offline or unable to read video metadata
- **THEN** the card remains usable without an invented duration or automatic playback.

#### Scenario: A user opens a card or expands it directly

- **WHEN** either view opens without a 1280 rendition
- **THEN** the browser loads the original directly without forwarding connector credentials or storing the signed URL in the offline shell

#### Scenario: The original cannot be rendered

- **WHEN** signing fails, the browser cannot decode the file or video renewal fails
- **THEN** the viewer reports unavailable media, the editor retains a separate Open original action and navigation and metadata editing remain available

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
