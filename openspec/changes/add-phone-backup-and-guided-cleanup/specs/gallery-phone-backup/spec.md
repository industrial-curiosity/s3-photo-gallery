# Phone backup and guided cleanup

## ADDED Requirements

### Requirement: Selection and missing backups

The PWA SHALL offer Phone backup for a capable library on iPhone and Android. It SHALL use explicit multi-file selection, default to Needs backup and distinguish the current selection from historical activity.

#### Scenario: A mixed selection

- **WHEN** a selection includes an absent photo, an active verified video and a trashed duplicate
- **THEN** the photo is offered for backup by default, the video appears in review and the trashed match offers inspection and explicit Restore without automatic upload or restoration
- **AND** counts refer only to selected files, including separate local occurrences of identical bytes

#### Scenario: Queue a subset or all missing files

- **WHEN** the user selects individual missing files or chooses all missing files
- **THEN** the PWA displays the count, bytes and possible AWS storage, transfer and request charges before upload, without a second permission acknowledgement or gallery-defined size ceiling
- **AND** picker cancellation queues nothing and an unreadable file or provider limit is reported individually

#### Scenario: Repeat the scan

- **WHEN** the user returns after manually removing some files
- **THEN** the PWA offers another selection and reconciles it with current library evidence without claiming that unselected files were deleted or the whole phone was backed up

### Requirement: Durable foreground queue

The PWA SHALL persist per-file progress across restarts, isolate work by connector, catalog and generation, and let users pause, retry or cancel outstanding transfers without deleting originals.

#### Scenario: An upload is interrupted

- **WHEN** the connection drops or the PWA closes during a transfer
- **THEN** reopening the authorized library restores progress, reconciles accepted parts and requests reselection only where access to bytes was lost
- **AND** a different file with the same name and size cannot resume the transfer

#### Scenario: A transfer completes while its response is lost

- **WHEN** the app reopens after S3 accepted a completion or the API committed a publication
- **THEN** it recovers the result by operation identity before retrying and never publishes a second item

#### Scenario: Device storage fails

- **WHEN** local persistence fails or browser data is evicted
- **THEN** the PWA reports the loss of local recovery information, retrieves authorized outstanding jobs when available and requests a new selection for missing local inputs

#### Scenario: Session or destination changes

- **WHEN** the user locks, switches libraries, forgets the connector in another tab or encounters a generation change
- **THEN** further processing stops for that session, stale responses cannot repopulate it and Forget removes the connector's local queue and history across tabs
- **AND** work from another library remains isolated

#### Scenario: Cancellation races completion

- **WHEN** cancellation arrives before completion is claimed
- **THEN** the API stops issuing grants and aborts incomplete transfers
- **AND** if completion already won, the user sees its reconciled status and cancellation cannot remove a stored original

### Requirement: Evidence before cleanup

The PWA SHALL separate queued, uploading, verifying, failed, verified and comparison states. It SHALL guide manual review only for recoverable, active matches in the connected library. It SHALL never initiate deletion on the device, a synced library or the gallery as part of backup.

#### Scenario: Review a verified selection

- **WHEN** the user opens cleanup review
- **THEN** the app rechecks current library identity, active status, object identity and original access, displays available previews, names, dates, sizes, photo and video counts and estimated selected bytes, and offers original inspection
- **AND** it explains how to match items in Photos or Google Photos, how synced deletion may affect other devices and cloud copies, and why selected bytes do not guarantee reclaimed space

#### Scenario: The picker may have changed the original

- **WHEN** a verified file may be converted, edited, missing a paired component, undecodable or otherwise unconfirmed as a complete original
- **THEN** Needs comparison shows the verified supplied file with a warning and a placeholder when necessary, separate from confirmed originals
- **AND** the app advises keeping the source until the user can identify and compare all intended originals

#### Scenario: Evidence is incomplete or stale

- **WHEN** any transfer is pending, failed, unverified, offline, inaccessible, changed, trashed or removed
- **THEN** the affected item is excluded from cleanup recommendations and totals, the reason and recovery action are visible and unrelated successes remain reviewable
