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

The client SHALL keep release assets separate from authenticated calls and private media, preserve older release discovery and scope cached metadata, verified previews and original photos to connector, catalog and generation.

#### Scenario: Connectivity is lost

- **WHEN** a user opens a cached library offline or loses connectivity while editing
- **THEN** the available shell shows Offline and suspends browsing and cloud saves, preserving the view and unfinished work
- **AND** reconnect resumes the normal authenticated library checks and restores the view when safe, requesting credentials when needed

#### Scenario: Preview verification or storage fails

- **WHEN** a preview checksum fails or device space runs short
- **THEN** corrupt bytes never enter the preview cache, least recently used previews are eligible for eviction and browsing can continue without persisting new data

#### Scenario: A stale client requests a fresh entry

- **WHEN** the user loads the same site with a refresh query during an upgrade
- **THEN** the shell cache does not intercept the query and connection data and publisher trust survive the update

#### Scenario: Opening a gallery URL without connectivity

- **WHEN** an installed client navigates offline to the gallery entry with only supported view parameters
- **THEN** the shell can show Offline without serving private media or saving the query in its cache

### Requirement: Original viewing

The gallery SHALL use a fresh authorized local original photo when available and otherwise request the signed original for an opened image or video in both editor and fullscreen, independently of preview readiness, and render grid artwork from small previews. For visible videos only, the gallery MAY request signed video metadata online to determine length.

#### Scenario: Looking up a duration

- **WHEN** a visible video lacks a known length
- **THEN** the gallery limits concurrent metadata loads, releases them when cards leave view and reuses successful lengths for the open library without persisting signed URLs

#### Scenario: Metadata unavailable

- **WHEN** offline or unable to read video metadata
- **THEN** the card remains usable without an invented duration or automatic playback.

#### Scenario: A user opens a card or expands it directly

- **WHEN** either view opens with neither a 1280 rendition nor a fresh original photo hit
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

### Requirement: Gallery identity and publisher credit

The gallery SHALL use one two-tone mark depicting fingers holding a film negative beside the S3 Photo Gallery title, as its favicon and as its installed application icon. Beneath the title the gallery SHALL present the publisher icon at one em square beside “industrial curiosity” as a single link.

The welcome screen SHALL show the same mark and publisher link with the prefix “powered by” on desktop and mobile.

#### Scenario: Opening the library chooser

- **WHEN** a user opens “Your photo libraries” on a wide or narrow screen
- **THEN** the gallery mark replaces the stacked photos above the heading and the introduction is followed by “powered by”, the one-em publisher icon and the linked name “industrial curiosity”
- **AND** the masthead credit retains its original wording without the prefix

#### Scenario: Following the credit

- **WHEN** a user activates the publisher icon or its text in either location
- **THEN** https://industrialcuriosity.com/ opens in a new tab without a referrer, opener or library information and the gallery stays open

#### Scenario: Self-hosted and offline use

- **WHEN** a user loads the self-hosted gallery, switches libraries or reopens the installed shell offline
- **THEN** both images come from the versioned gallery shell without a publisher request

#### Scenario: Interrupted branding update

- **WHEN** a new release cannot cache the publisher icon
- **THEN** the previous complete shell remains available offline until a retry installs the complete release

### Requirement: Library menu and responsive header

The connected header SHALL replace the standalone lock button with an accessible hamburger menu containing Settings first and the active library's name with Lock and a padlock icon last.

#### Scenario: Opening and dismissing the menu

- **WHEN** a user opens the menu by keyboard, pointer or touch
- **THEN** the expanded state is announced, both actions fit within the viewport, Escape returns focus to the trigger and clicking outside dismisses the menu

#### Scenario: Switching and locking

- **WHEN** the user switches from personal to Family with the existing library selector and invokes Family · Lock
- **THEN** the usual unsaved work guard applies, cancellation preserves the session and confirmed Lock clears all tab session keys and returns to setup with remembered credentials handled as before

#### Scenario: Opening the library menu beside a scrollbar

- **WHEN** a user opens the library menu while a vertical scrollbar occupies layout space or overlays the right edge of the page
- **THEN** the library selector, storage total, menu trigger, Settings and named Lock action remain fully visible and operable clear of the scrollbar without horizontal scrolling

#### Scenario: Widening the window while zoomed in

- **WHEN** the user widens a connected gallery from 768 to 3840 CSS pixels at normal scale or with pinch zoom active
- **THEN** the library menu button stays inside the visible window before the user clicks or focuses it
- **AND** resizing or panning horizontally with the menu open keeps Settings and Lock visible and operable

#### Scenario: Narrow header

- **WHEN** a long library name, storage total and update notice share a 320 CSS pixel wide window
- **THEN** the brand, selector, usage and menu remain reachable with space at both edges and no horizontal page scroll

### Requirement: Settings and About

Settings SHALL open a themed modal with an immediately applied “Autoplay videos with sound” checkbox enabled by default and an About section.

#### Scenario: Changing the playback default

- **WHEN** the user disables sound, closes Settings and reopens the site or switches libraries in the same browser profile and site
- **THEN** the setting remains off until enabled again and newly opened videos autoplay muted in both views without sharing library data

#### Scenario: Browser storage unavailable for the preference

- **WHEN** the browser refuses to save the preference
- **THEN** it still applies in this tab, the dialog explains the limitation and the user can retry by changing the setting again

#### Scenario: Viewing About

- **WHEN** Settings opens
- **THEN** the gallery's film logo, S3 Photo Gallery name, displayed release version, support message and donation action appear in the gallery theme without loading third-party content

#### Scenario: Supporting development

- **WHEN** the user activates the donation link
- **THEN** https://industrialcuriosity.com/p/donate opens in a new tab without a referrer, opener or gallery parameters and checkboxes and gallery state remain intact

#### Scenario: Closing Settings

- **WHEN** the user navigates the modal with the keyboard and closes it using Escape or Close
- **THEN** focus stays within the modal until dismissal, gallery shortcuts do not fire and focus returns to the menu trigger

### Requirement: Library photo cache preference

Settings SHALL identify the active library and offer an immediately applied, device-local original photo checkbox above general settings and About. The choice SHALL default off independently of metadata and preview caching.

#### Scenario: Changing libraries

- **WHEN** an existing user enables original photo caching in A and switches to B
- **THEN** B retains its own choice, A retains its choice on return and the sound preference remains global

#### Scenario: Turning off or forgetting

- **WHEN** a user disables the option or forgets A while another tab is downloading a photo
- **THEN** A's cached originals are removed, a late write cannot restore them and B's entries remain intact

#### Scenario: Preference storage fails

- **WHEN** the browser rejects the change
- **THEN** the dialog reports failure and permits retry without claiming that caching or deletion succeeded

### Requirement: Bounded original photo reuse

The client SHALL cache only verified original images of positive size up to and including 10 MiB opened in the editor or fullscreen with consent. It SHALL exclude original videos and signed URLs and limit reuse to the unlocked connector, catalog, generation and media ID.

#### Scenario: Fresh and expired views

- **WHEN** a user reopens a retained 10 MiB photo after 23 hours and again 24 hours after insertion
- **THEN** the first repeat needs no signing or transfer and the second requires a fresh signed request

#### Scenario: Bypassing storage

- **WHEN** a photo exceeds the limit, consent is absent, a video opens or the user chooses Open original or Download original
- **THEN** the existing signed delivery path remains available without populating the original cache and videos retain ranged playback

#### Scenario: Storage pressure or corrupt bytes

- **WHEN** a response is truncated or its size or whole-file digest differs
- **THEN** the client rejects those bytes and permits retry
- **WHEN** a verified image cannot be persisted
- **THEN** the user can still view it

#### Scenario: Shared budget

- **WHEN** stored media exceeds the smaller of 256 MiB and 10% of estimated origin quota
- **THEN** eviction removes expired entries first, then least recently used originals before previews until within budget

### Requirement: Removal convergence

The client SHALL remove obsolete media and cached bytes from the affected library on confirmed logical removal or snapshot reconciliation and prevent stale replies from restoring them.

#### Scenario: Open viewer on another device

- **WHEN** a device reconnects with a deleted photo open and an outstanding thumbnail request
- **THEN** the viewer advances or closes, cached copies and stale actions disappear and the late response cannot repopulate them

#### Scenario: Re-import or second library

- **WHEN** a delayed removal arrives after a newer import or another library has the same file ID
- **THEN** the newer import and the other library remain intact

### Requirement: One thumbnail configuration per library

The PWA SHALL expose grid and viewer longest edges and WebP qualities in the active library's Settings dialog, using the same S3 configuration as photo-copy. Values SHALL be integers. Grid edges span 96–320 px, viewer edges 400–1280 px and qualities 1–100.

#### Scenario: A library has no configuration

- **WHEN** absence is confirmed
- **THEN** both applications use 256 px at quality 65 for the grid and 1024 px at quality 75 for the viewer
- **AND** the migration contract initializes those defaults only if absent and otherwise automatically adopts the latest stored values

#### Scenario: The owner saves new values

- **WHEN** either application successfully saves a valid configuration
- **THEN** the next settings load and new generation job in that library use the latest successful save, leaving other libraries, existing images, grid display preferences and device cache choices unchanged
- **AND** Restore defaults fills the form without persisting until Save

#### Scenario: Concurrent edits

- **WHEN** the configuration changed since the editing application loaded it
- **THEN** the stale save cannot overwrite it, the user sees the newer values alongside the proposed changes and can explicitly save again against that version

#### Scenario: Configuration cannot be trusted

- **WHEN** the stored document is unreadable, malformed or incomplete, or a submitted value is invalid
- **THEN** the gallery reports the problem without overwriting the document or silently using defaults and allows retry without losing verified originals

### Requirement: Compatible on-device previews

The PWA SHALL use the effective settings for grid thumbnails, viewer previews and video posters, preserve aspect ratio, apply intrinsic orientation once and avoid enlargement. Quality 100 SHALL produce lossless WebP of the resized image.

#### Scenario: Custom sizes and qualities

- **WHEN** a user uploads decodable media with grid 192 at quality 60 and viewer 800 at quality 100
- **THEN** the PWA fits the long edges within 192 and 800 respectively and uses lossless compression for the viewer
- **AND** the existing 320 and 1280 slots retain their names and carry actual dimensions, checksum, recipe and compatible compression markers

#### Scenario: Unsupported encoding

- **WHEN** the device cannot decode the source or cannot produce the requested WebP mode
- **THEN** the affected slot stays retryable with a placeholder, no substitute format is labeled WebP and the selected original can still be backed up for comparison
