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

The gallery SHALL request the current entry on online navigation, register the stable worker on launch and limit background checks across tabs to one attempt every six hours.

#### Scenario: Reload after a deployment

- **WHEN** a user reloads during the background interval
- **THEN** the new page and its matching assets load together and saved connections and site trust remain available

#### Scenario: A background check fails

- **WHEN** a visible online tab reserves an attempt and the worker update fails
- **THEN** the current release stays available, the client reports the failure and returning online within the interval does not trigger a retry storm

#### Scenario: Two online tabs resume together

- **WHEN** six hours have elapsed since the last check
- **THEN** only one tab initiates the background update check

### Requirement: Activation

The gallery SHALL silently activate matching builds and offer an opaque user-controlled refresh for changed builds.

#### Scenario: An update arrives during a draft or batch

- **WHEN** an update arrives during a draft or batch
- **THEN** the app preserves work and waits for safe user activation before reloading on controller change

#### Scenario: Another tab activates a new worker

- **WHEN** the controller changes without a refresh request in this tab
- **THEN** this tab keeps its current work and offers refresh only if its build differs from the controller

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
