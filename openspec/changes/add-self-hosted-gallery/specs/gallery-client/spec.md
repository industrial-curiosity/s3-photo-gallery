# Gallery client

## ADDED Requirements

### Requirement: Installable shell

The gallery SHALL precache a complete versioned PWA with manifest, icons and visible UTC YYMMDD.HHmm build stamp.

#### Scenario: Installation of an upgrade fails midway

- **WHEN** installation of an upgrade fails midway
- **THEN** the previous complete shell still opens offline

### Requirement: Release frequency

The gallery SHALL limit live application update checks to one attempt per installation per twelve hours including failures and initial registration.

#### Scenario: Two online tabs resume exactly twelve hours after the last attempted check

- **WHEN** two online tabs resume exactly twelve hours after the last attempted check
- **THEN** only one sends a release request and neither repeats it before another twelve hours elapse

### Requirement: Activation

The gallery SHALL silently activate matching builds and offer an opaque user-controlled refresh for changed builds.

#### Scenario: An update arrives during a draft or batch

- **WHEN** an update arrives during a draft or batch
- **THEN** the app preserves work and waits for safe user activation before reloading on controller change

### Requirement: Private previews

The gallery SHALL cache verified 320 and 1280 renditions in bounded connector-specific IndexedDB storage and prioritize visible items.

#### Scenario: A cached grid is revisited on a slow connection

- **WHEN** a cached grid is revisited on a slow connection
- **THEN** available previews display without signature requests and missing previews never trigger automatic original downloads

### Requirement: Original delivery

The gallery SHALL issue short-lived signed GETs only for validated IDs and variants and support ranged video playback.

#### Scenario: A playback URL expires during a seek

- **WHEN** a playback URL expires during a seek
- **THEN** the client requests renewed authorization without exposing its API key to S3 or caching signed URLs in the shell
