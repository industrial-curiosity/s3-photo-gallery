# Password-manager support and passphrase reset

## Why

Connecting a library currently discourages autofill for both the API endpoint and connector key. Someone who forgets the passphrase protecting a saved key needs a way back into the library without removing the connection and losing local data.

## What Changes

- Let password managers recognize the API endpoint and connector key as a login pair. Keep the existing labels, manual entry and explicit Open library action.
- Offer Reset passphrase from encrypted library unlock. Verify the supplied credentials against the existing library, then let the user set a new passphrase without the old one.
- Preserve the connection, preferences, local links, cached media and pending work. Cancellation or failure leaves the saved credential intact.
- Keep the gallery's Remember key options independent of browser autofill. Exclude key issuance, revocation, account recovery services and password-manager-specific instructions.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `gallery-access` — recognize connector credentials in sign-in forms and reset endpoint-bound protection on this device.

## Impact

The gallery website, connection tests and operator documentation change. Existing owner APIs and photo-copy need no changes. Reset uses the existing authenticated library read, with ordinary request costs. No new dependency, infrastructure, identity provider or data transfer to the publisher is introduced. Hosted trust remains a prerequisite to showing credential fields. A manager's save and fill prompts depend on its own settings and browser support.
