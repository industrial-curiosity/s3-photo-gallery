# Mobile media selection and preview recovery

## ADDED Requirements

### Requirement: Album and device file selection

Phone backup SHALL keep Choose files and Back up files as the primary actions. It SHALL provide a secondary Browse device files route and explain how to find camera media without assuming that any particular provider or folder exists.

#### Scenario: Camera is missing from the first picker

- **WHEN** the default chooser shows cloud photos or omits a local album
- **THEN** the user can return to the same screen, see how to look for Albums in Photos or Camera under DCIM on Android and request a general file chooser
- **AND** iPhone guidance distinguishes Photo Library albums from files saved in Files

#### Scenario: Mixed files and repeat selection

- **WHEN** either route returns multiple files including a video, a duplicate, an unsupported document and an unreadable item
- **THEN** each receives the same media, timestamp and library checks as applicable, with individual failures and only missing eligible files checked by default
- **AND** canceling another chooser preserves selections, queue progress and completed results, and choosing the same file again works

#### Scenario: Late picker result

- **WHEN** a picker returns after closing backup, locking, switching libraries or changing generation
- **THEN** no returned file enters another session or starts an upload

### Requirement: Explain preview outcomes independently of backup

The PWA SHALL distinguish the verified file from its grid thumbnail and viewer preview, report the known failure stage in everyday language and offer a relevant recovery action. A preview SHALL never constitute evidence of a complete original.

#### Scenario: A verified movie has no usable frame

- **WHEN** the browser times out waiting for a video frame or reports it cannot open the video
- **THEN** the row preserves Backed up and View in gallery, explains whether waiting timed out or opening failed and suggests a matching retry or another browser
- **AND** it offers original comparison with a placeholder and advises keeping uncertain sources without claiming corruption or a specific codec problem

#### Scenario: Only one preview fails

- **WHEN** a thumbnail succeeds and drawing, encoding, settings validation or publishing the viewer preview fails
- **THEN** the thumbnail remains available and the row identifies the missing viewer preview and affected stage
- **AND** retry repairs only missing previews, preserves the original and its date, and clears resolved warnings after reconciliation

#### Scenario: Recovery across sessions

- **WHEN** the user reopens backup with missing previews and no local file handle
- **THEN** the app requests reselection of the same bytes for repair and explains any known cause without exposing private paths or raw exceptions
- **AND** missing history produces a neutral explanation, a changed file cannot repair that item and another library cannot inherit its warning

#### Scenario: An interruption changes the evidence

- **WHEN** the operation is canceled, the original fails verification or the library cannot confirm its current status
- **THEN** the actual backup state and recovery action take priority over preview details, cancellation is never labeled a format failure and cleanup stays unavailable for unverified items

### Requirement: Backup failure history

Phone backup SHALL keep failed attempts in the library's activity history until cleared or aged out, independently of the current upload result.

#### Scenario: A retry succeeds

- **WHEN** a failed upload succeeds on a later attempt
- **THEN** backup history retains the earlier failure stage and safe explanation separately from the current result

### Requirement: Back up shared media automatically

A supported installed Android PWA SHALL accept Gallery photo and video shares in memory. It SHALL explain the website host exposure if interception fails and preserve the in-app alternatives. A share SHALL authorize backup only for its batch after destination resolution, connection and all checks. In-app selection SHALL continue to require Back up files. Sharing SHALL never delete or restore media.

#### Scenario: One saved library

- **WHEN** the user shares files with one saved library
- **THEN** the gallery opens that destination automatically using available credentials and continues after any necessary unlock without a separate open or start action

#### Scenario: Multiple libraries

- **WHEN** several libraries are saved
- **THEN** a dedicated page shows a button for each destination and a dismissal button
- **AND** one tap connects to the chosen destination with no intervening confirmation or lookup against other libraries

#### Scenario: No saved library

- **WHEN** a share arrives before setup
- **THEN** completing the first authorized connection continues the batch automatically

#### Scenario: Untrusted website

- **WHEN** another website submits a multipart form to the share endpoint
- **THEN** the worker rejects it locally without queuing any files

#### Scenario: Share from Camera or another album

- **WHEN** the user shares multiple photos and videos to the installed gallery with the active handler
- **THEN** the worker handles the request locally without forwarding the files, shows the count and resolves the destination
- **AND** the normal backup list checks the entire batch before automatically starting eligible missing uploads once per content ID, skipping invalid, undated, existing, queued and trashed files

#### Scenario: Destination unavailable

- **WHEN** the library is locked, offline, unavailable, busy in another tab or lacks uploads
- **THEN** the user sees how to connect, retry, choose another library or dismiss without losing existing queued work or silently sending files elsewhere

#### Scenario: Concurrent or interrupted shares

- **WHEN** two shares arrive close together or a handoff expires, is replayed or is lost on restart
- **THEN** only the window claiming each distinct handoff receives its files once and a lost handoff offers sharing again or choosing files
- **AND** no unassigned media is persisted and switching libraries after adoption cannot carry files into the new destination

#### Scenario: Invalid share or missing registration

- **WHEN** an intercepted request is malformed or contains only text or links
- **THEN** the app does not follow links or forward the body, explains how to choose supported media and leaves existing work intact
- **AND** the in-app selection routes remain usable without installation or share registration

#### Scenario: Returning to the gallery after backup

- **WHEN** the user closes backup or reopens the library while another window holds the edit lock
- **THEN** the gallery loads without waiting for that lock and leaves edit replay to its owner
- **AND** a slow recovery check allows partial online results and does not itself trigger an unsaved changes warning
- **AND** active saves and unsaved drafts still trigger the warning
