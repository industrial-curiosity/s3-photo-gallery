# Connector autofill and local passphrase recovery

## Context

The connection form in `static-website/index.html` discourages autofill on both credentials. In `app.mjs`, selecting an encrypted library hides its key input and attempts to unlock the existing ciphertext. Normal opening prefers session credentials and copies existing protection forward. Forget library removes the connector and clears data indexed by its ID. Recovery must explicitly choose the newly supplied key while preserving that ID.

## Goals / Non-Goals

Support saving and filling one endpoint and key pair per library, including multiple logins on one gallery origin. Allow users with valid library credentials to replace forgotten local protection. Preserve the default tab session, optional Remember key modes, hosted trust, ordinary Lock and the existing ten-character passphrase minimum. Exclude password-manager integrations requiring SDKs, vault access, account registration, new recovery secrets and changes to the owner API.

## Decisions

### Expose a conventional sign-in form

Keep API endpoint and Connector key together in the existing form with stable IDs, descriptive names, associated labels and its submit button. Name the inputs `username` and `password`. Use a text input with a URL keyboard for the endpoint because some managers skip URL inputs when matching usernames. Keep the HTTPS and saved endpoint checks before sending credentials. Place Display name after the masked key so only the endpoint precedes it as a username candidate. Keep unlock and new-passphrase controls separate from active sign-in fields. Disable inactive credential controls and clear transient values on mode or library changes. Do not add instructions about managing the passphrase in a vault.

Use standard [HTML login hints](https://developer.apple.com/documentation/security/enabling-password-autofill-on-an-html-input-element) and [form grouping](https://developer.1password.com/docs/web/compatible-website-design/). The website origin identifies the login site. The API URL distinguishes libraries there. A manager may fill asynchronously without firing the same events as typing. Read the current fields at explicit submission. Preserve valid existing tab-session resume. Never initiate a connection merely on autofill. Keep the trust screen ahead of sign-in and keep credentials out of native form navigation, URLs, logs and analytics. Preserve form-action restrictions, JavaScript submission and the existing bearer request with redirects rejected.

### Verify first, then replace device protection

1. Offer Reset passphrase beside the passphrase input on encrypted unlock, including after an incorrect passphrase. Capture the chosen connection ID, canonical endpoint, catalog ID, generation and encrypted value. Show the saved endpoint with the credential pair and allow Cancel back to unlock.
2. Use the same HTTPS normalization and validation as ordinary setup. Compare the submitted endpoint with the saved one before any request. If different, stop and show the mismatch. Send only the supplied key to the saved endpoint through the existing pinned client and GET /v2/library. Never substitute a remembered or session key. Reject invalid credentials, malformed results and identity changes. Provide a retry without clearing the existing encrypted entry.
3. After verification, reuse the protection dialog in reset mode with a new passphrase and explicit confirmation. Omit the plaintext choice in this mode. Keep the supplied key in memory only until cancellation or completion. Use the existing endpoint-bound secret helper with a fresh salt. A valid rotated connector key works because the API verifies it independently of the old local ciphertext.
4. Recheck the active attempt, selected ID and latest saved record after asynchronous work. Replace only the encrypted credential in the latest matching entry, preserving the rest of the collection and local namespaces. Perform one replacement write to the existing libraries record. Never remove the old entry first. Ordinary opens must retain the latest encryption rather than copying an obsolete snapshot back into storage.
5. After a successful write, open the same library through the normal session path using the verified result. Clear transient fields. A later session or browsing failure must report that the new passphrase was saved and allow reopening. Reset leaves the server key and other already authenticated sessions unchanged.

### Handle competing actions and failure

Use the existing attempt cancellation, storage events and connector removal notifications to invalidate stale work. Abort on selection changes, Lock, Forget or cancellation. Check identity and ciphertext again immediately before writing. Suppress duplicate submission. Ignore late replies. Offline recovery waits for an explicit retry once online. Existing saved data must survive a rejected request, encryption error or failed replacement. Never call clearLibrary during reset. Keep local-only passphrases out of all network requests.

## Risks / Trade-offs

Autofill and save prompts depend on browser and manager heuristics. The gallery cannot read a manager's stored pairing or guarantee suggestions, especially with several libraries at the same site. Keep the endpoint visible, preserve endpoint pinning and verify the actual submitted key. Manual entry remains fully supported. Test real save and refill separately from synthetic form filling. Recovery requires an accepted connector key and reachable API, just like opening the library.

## Rollout and rollback

Ship through the normal static website release and service worker update. Preserve the stored connector shape and existing legacy unlock path. A successful reset writes the current encrypted format supported by the preceding gallery build. Rolling back the website removes the new controls while retaining the replacement credential. No migration, AWS configuration change, producer handover or external provider registration is required. Coordinate overlapping setup and browser test edits with the separate Trash change without changing its permissions or release order.
