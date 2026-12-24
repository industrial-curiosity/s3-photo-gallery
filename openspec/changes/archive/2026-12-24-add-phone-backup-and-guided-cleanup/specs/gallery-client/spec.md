# Shared library thumbnail settings

## ADDED Requirements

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
