# Changelog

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
