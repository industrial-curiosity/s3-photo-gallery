# gallery-phone-backup Specification

## Purpose

Define how people select files, resume backups, preserve dates and verify stored copies before manually removing phone media.

## Requirements

### Requirement: Selection and missing backups

The PWA SHALL offer Phone backup for a capable library on iPhone and Android. It SHALL use explicit multi-file selection, prioritize missing files and show one continuous list through checking, upload and completion.

#### Scenario: First backup

- **WHEN** the user opens Phone backup and chooses files
- **THEN** Choose files opens the picker, checking starts automatically and Back up files starts the checked missing files
- **AND** the user sees the current step, progress, outcome and any necessary recovery beside each file without switching views or interpreting verification terms

#### Scenario: Finding results

- **WHEN** a file is backed up or already stored
- **THEN** the result stays visible and View in gallery opens that exact active item even with a legacy undated item, an identical filename or restrictive filters
- **AND** previous activity is secondary, distinguishes attempts from successful backups and never authorizes cleanup or claims a stale item is still accessible

#### Scenario: A phone cannot prepare a file

- **WHEN** an input is empty, unavailable, unsupported or fails during processing
- **THEN** the affected file shows the known failure stage, whether upload began and an applicable recovery action without exposing private paths or guessing the cause
- **AND** unrelated files remain available for backup

#### Scenario: A mixed selection

- **WHEN** a selection includes an absent photo, an active verified video and a trashed duplicate
- **THEN** the photo is offered for backup by default, the video is marked Already backed up and the trashed match offers inspection and explicit Restore without automatic upload or restoration
- **AND** counts refer only to selected files, including separate local occurrences of identical bytes

#### Scenario: Queue a subset or all missing files

- **WHEN** the user selects individual missing files or chooses all missing files
- **THEN** the PWA displays the count, bytes and possible AWS storage, transfer and request charges before upload, without a second permission acknowledgement or gallery-defined size ceiling
- **AND** picker cancellation queues nothing and an unreadable file or provider limit is reported individually

#### Scenario: Repeat the scan

- **WHEN** the user returns after manually removing some files
- **THEN** the PWA offers another selection and reconciles it with current library evidence without claiming that unselected files were deleted or the whole phone was backed up

### Requirement: Best available media timestamp

The desktop and mobile PWA SHALL resolve a valid timestamp for every new photo or video before backup. It SHALL automatically use the strongest valid evidence available in the selected file, in descending order of priority.

1. Original capture date and time with a known offset.
2. Original capture date and time without a known offset.
3. Other embedded creation or date metadata, including movie header creation time and general EXIF date and time.
4. An unambiguous camera filename containing a valid date and time.
5. File modification time supplied by the picker.

The PWA SHALL identify the source and distinguish estimated dates and unknown offsets from confirmed capture metadata. It SHALL skip invalid candidates and never generate a timestamp from selection, retry or upload time.

#### Scenario: A camera records local time without an offset

- **WHEN** a JPEG or HEIC contains a valid original date and time without an offset and a later modification timestamp
- **THEN** the gallery preserves the original calendar day, clock time and available fractional precision, marks the offset as unknown and makes the same choice on devices in different time zones

#### Scenario: A video has multiple timestamps

- **WHEN** an MP4 or MOV contains an offset-bearing original capture time and a different movie header creation time
- **THEN** the original time, offset and fractional precision win, even across a UTC day boundary
- **AND** if original capture metadata is absent or invalid, a usable movie header creation time wins over the filename and file modification time

#### Scenario: Only a filename or file modification time is usable

- **WHEN** embedded metadata is absent, malformed or unusable, including when a preview cannot be decoded
- **THEN** an unambiguous camera date and time in the filename wins over modification time
- **AND** otherwise the selected file's valid modification time supplies the timestamp automatically, visibly identified as an estimate even when it may reflect an export

#### Scenario: No usable timestamp is supplied

- **WHEN** even file modification time is missing or invalid
- **THEN** the affected row offers date and time entry before upload, explains why and lets the user continue backing up other files
- **AND** a supplied date is protected as a manual correction

#### Scenario: A queued file is selected again

- **WHEN** the same bytes resume with a different filename, modification time or device time zone
- **THEN** the previously resolved timestamp and its source survive restart and retry without changing the operation identity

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

- **WHEN** the user chooses the optional Free up space action
- **THEN** the app rechecks current library identity, active status, object identity and original access, displays available previews, names, dates, sizes, photo and video counts and estimated selected bytes, and offers original inspection
- **AND** it explains how to match items in Photos or Google Photos, how synced deletion may affect other devices and cloud copies, and why selected bytes do not guarantee reclaimed space

#### Scenario: The picker may have changed the original

- **WHEN** a verified file may be converted, edited, missing a paired component, undecodable or otherwise unconfirmed as a complete original
- **THEN** the cleanup flow explains what to compare and shows the verified supplied file with a warning and a placeholder when necessary, separate from confirmed originals
- **AND** the app advises keeping the source until the user can identify and compare all intended originals

#### Scenario: Evidence is incomplete or stale

- **WHEN** any transfer is pending, failed, unverified, offline, inaccessible, changed, trashed or removed
- **THEN** the affected item is excluded from cleanup recommendations and totals, the reason and recovery action are visible and unrelated successes remain reviewable
