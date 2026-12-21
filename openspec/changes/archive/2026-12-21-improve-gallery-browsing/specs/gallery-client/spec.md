# Gallery client changes

## MODIFIED Requirements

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

## ADDED Requirements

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
