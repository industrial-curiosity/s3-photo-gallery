# Improve gallery browsing

## Why

Large libraries make albums difficult to find, and browser navigation loses the user's place. On phones, a single oversized thumbnail can occupy a row, the range separator looks like a negative number, and reopening a photo repeats a private download.

## What Changes

- Let each library opt into keeping opened original photos up to 10 MiB for 24 hours on this device. Exclude all original videos.
- **BREAKING** Replace the cached offline browsing guarantee with an Offline state and recovery on reconnect. Keep the installed shell and protect unfinished work.
- Let thumbnail widths shrink within bounds and keep the visible item when the grid changes.
- Make filters, ordered sorts and paging navigable with Back and Forward. Default to newest capture first, including within albums. Show complete result ranges and handle empty views.
- Replace the album dropdown with a searchable, clearable combobox.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `gallery-client` adds library settings, bounded original photo reuse and online-only browsing.
- `gallery-manager` defines responsive sizing, URL navigation, album selection and pager behavior.

## Impact

Only this repository's browser client, tests and guides change. Owners and hosted users retain the existing publisher trust boundary. Opting in exposes additional private bytes to site code and the device profile. Readable filter values can appear in history and host logs on reload. Cache hits save signing requests and transfers at the cost of device storage and verification. No new infrastructure, packages, recurring services, API, catalog or photo-copy changes are needed.
