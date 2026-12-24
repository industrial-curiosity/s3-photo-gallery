# Changelog

## [Android sharing and mobile backup recovery] - 2026-12-24

### Added

- Share photos and videos from Android Gallery to the installed app. A single saved library opens automatically. With several libraries, tap one destination. Eligible uploads start after the entire batch is checked.
- Use **Browse device files** when the photo picker omits an album. Files chosen inside the app still require **Back up files**.
- Review failed attempts in backup history, including the stage and known cause of a failure even after a successful retry.

### Fixed

- A missing preview now has its own explanation and retry action. Repairing it preserves the verified original and its date.
- The gallery can open after sharing while another window holds the edit lock. Checking for unfinished edits no longer triggers an unsaved changes warning.

### Security

- Install from a trusted host. If the service worker misses a share, the host may receive the files before library selection. See [Phone backup](docs/operations.md#phone-backup).

## [Phone backup and guided cleanup] - 2026-12-24

### Added

- Choose photos and videos, check for existing copies and back up missing files directly to S3. Resume interrupted uploads and open verified files in the gallery.
- Review verified copies before manually freeing space. Keep the source when a picker may have converted a file or omitted a paired photo or video.
- Set thumbnail sizes and quality per library using the settings shared with photo-copy. A missing preview can be retried independently.
- Create a standalone library or enable [Phone backup](docs/operations.md#phone-backup) on an existing v2 library.

### Changed

- Deploy the matching owner API before publishing the website. New backups require a timestamp. The gallery uses capture information first, estimates from file modification time last and asks for a date if necessary.

### Security

- Uploads default to off. Setting `api.uploads` to `true` lets every valid library key upload files and change shared thumbnail settings. Review trusted origins and transfer costs before enabling uploads.

## [Permanent Trash deletion] - 2026-12-22

### Added

- Use **Delete permanently** for one or more trashed items, or **Empty Trash** for the entire library, including items hidden by filters. Review the count and estimated space before confirming. Deletion removes all stored versions of cloud originals and previews and cannot be undone.
- Reopen the library to resume interrupted cleanup. Local photo-copy files remain available for re-import.

### Security

- Updating the owner API grants permanent deletion to every valid library connector key. Update the website too, and keep older photo-copy writers stopped until [cleanup finishes](docs/operations.md#delete-permanently).

## [Password manager support and passphrase reset] - 2026-12-22

### Added

- Save the API endpoint as the username and the connector key as the password for the gallery site. Autofill leaves the display name unchanged.
- Choose **Reset passphrase** and verify the current connector key to replace a forgotten passphrase without losing cached media, settings, duplicate links or pending work.

## [Gallery browsing and photo caching] - 2026-12-21

### Added

- Type part of an album name to find it. Choose **Clear album** to show all albums.
- Use Back and Forward to restore filters, sorting and paging. Search terms and labels appear in the URL and may remain in browser history and site logs.
- In each library’s **Settings**, opt into caching opened original photos up to 10 MiB for 24 hours on this device. Original videos remain uncached.

### Changed

- Thumbnails shrink within limits on narrow screens. Selecting an album keeps your chosen sort, which defaults to newest capture first.
- Browsing pauses offline until the gallery reconnects. See [reconnection and library settings](docs/operations.md#review-and-edit-media).

### Fixed

- Both pagers show a complete range or zero results, removing the apparent negative numbers beside the slider.

## [Film loader for originals] - 2026-12-21

### Added

- The editor and fullscreen viewer show a moving film frame while an original photo or the first frame of a video loads.

## [Photo and video zoom] - 2026-12-21

### Added

- In the editor and fullscreen, use the mouse wheel to zoom photos and videos up to 10×. Drag to pan. Switching views keeps your zoom level and focal point.
- Quickly click a video to play or pause at any zoom level. Dragging leaves playback unchanged. Playback controls stay fixed while zoomed in.

## [Gallery layout when zoomed] - 2026-12-21

### Fixed

- The library menu, filters, pagers and grid stay within the visible window when you pinch to zoom, pan or resize the browser. Card controls stay clear of the grid scrollbar.

## [Gallery interactions and settings] - 2026-12-20

### Changed

- Keep paging during library checks without reloading unchanged thumbnails. The header, filters and grid share responsive margins.
- Ctrl-click or Command-click to toggle a thumbnail. Shift-click to add a range across pages.
- Open the library menu for Settings, About and the named Lock action. Videos start with sound when allowed. Turn sound off in Settings to start muted across libraries.

## [Fullscreen controls and gallery branding] - 2026-12-20

### Changed

- Fullscreen keeps the three-dot menu, Exit fullscreen and Close together at the top right, even in narrow windows.
- The welcome screen, header, browser tab and installed gallery share a two-tone film negative icon. The welcome screen adds a “powered by” credit. The Industrial Curiosity icon and name link to [Industrial Curiosity](https://industrialcuriosity.com/).

## [Gallery navigation, originals and automatic updates] - 2026-12-20

### Added

- Download original photos and videos from the grid, editor or fullscreen, including Trash. [Upgrade the owner API first](docs/operations.md#roll-out-or-reverse-download-support) to enable downloads.
- See the original pixel dimensions in fullscreen.

### Changed

- Date pickers open on the other endpoint when empty and keep one-sided filters until you choose a date.
- Outdated tabs reload automatically once online, visible and safe. Finish drafts and pending saves to allow the update. Older installations may need one manual reload.
- Website deployments package one build and [retain the current and previous releases](docs/operations.md#costs-and-rollback) in S3.

### Fixed

- Page navigation stays in sync while the library loads.
- Fullscreen photos and videos fit the viewport without cropping. Action menus stay within view after resizing or rotating the screen.

## [Library storage and gallery review] - 2026-12-19

### Added

- See measured library storage, original and thumbnail subtotals, estimated changes and measurement age on supported owner APIs. Deploy the [owner API update](docs/operations.md#library-storage) before publishing the site to enable storage reporting.
- Navigate with arrows and select in fullscreen with Space. Videos start muted when opened, which can increase transfer costs.
- Select all filtered matches, exclude pages and resume interrupted bulk edits. Changes through 1,280 selected items support grouped Undo. Larger edits require confirmation and clear history on first success.

## [Self-hosted gallery] - 2026-12-19

### Added

- Deploy the library API on its own or with an installable website. See the [owner setup guide](docs/operations.md) for configuration discovery and media CORS.
- Connect multiple libraries, resume each tab independently and browse cached previews offline.
- Filter by media type or missing labels, choose page sizes and see video lengths when available. Visible videos can incur additional storage reads.
- View originals in the editor and fullscreen. Rotate items, move them to gallery Trash, restore them or undo edits.
- Edit labels across pages. Shared tags appear in the field and faded tags keep their existing memberships until you change them.
- Mark duplicate groups locally in the browser alongside automatic matches.

### Changed

- **Breaking change** — Gallery writes require an isolated v2 catalog. Keep legacy libraries separate. Gallery Trash leaves migration Trash and original files untouched.

### Security

- The hosted website requires explicit trust. Connector keys stay in the tab by default. Remembered keys use passphrase encryption unless you explicitly accept unencrypted storage.
