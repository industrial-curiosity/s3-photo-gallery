# Password-manager support and passphrase reset tasks

## 1. Connector forms

- [x] 1.1 Update the connection form in static-website/index.html and its selection logic in app.mjs with stable field names and username and current-password autocomplete hints. Preserve visible labels, HTTPS checks and hosted trust.
- [x] 1.2 Separate active connector fields from unlock and new-passphrase inputs. Clear inactive credentials on selection changes and preserve explicit submission, manual entry, tab resume and Remember key behavior.

## 2. Passphrase reset

- [x] 2.1 Add Reset passphrase and Cancel to the encrypted unlock flow. Verify the supplied key through the existing pinned library client without using saved credentials or changing the connection.
- [x] 2.2 Reuse the protection dialog and endpoint-bound encryption for a confirmed replacement. Preserve the saved connection ID, preferences, links, caches, pending work and other connectors. Open the library after saving.
- [x] 2.3 Fence duplicate and stale actions across selection changes, competing tabs and normal opens. Handle failed verification, failed persistence and errors after saving distinctly. Never downgrade to plaintext or forget the library.

## 3. Verification

- [x] 3.1 Extend test/client.test.mjs for fresh and legacy encrypted records, a valid replacement key, rejection of a mismatched endpoint before sending credentials, identity changes and failed writes.
- [x] 3.2 Extend tools/browser-check.mjs for both viewport sizes. Cover the trust screen, field semantics, filling without typing events, no automatic submission, multiple libraries, regular unlock, wrong passphrase, reset, Lock and reopening with the new passphrase.
- [x] 3.3 Exercise cancellation, offline retry, revoked credentials, stale replies, concurrent replacement and Forget in another tab. Assert no secret appears in URLs, passphrases never reach the API and failed resets preserve the original record.
- [x] 3.4 Run npm run build, npm run test and npm run test:browser. Record a separate native password-manager check with synthetic credentials for saving and refilling two endpoints on the same gallery origin. Distinguish actual manager behavior from automated field filling.

## 4. Documentation

- [x] 4.1 Update docs/operations.md with the normal connection and Reset passphrase steps, including what stays on this device and what happens after key rotation.
- [x] 4.2 Update docs/local-verification.md with the synthetic browser checks and a repeatable save and refill check using a clean test profile. Keep real credentials out of evidence.

## Verification results

Build, one Jest test, 112 Node tests and the full Chromium browser suite passed at 1280 and 390 pixels. The separate [native password-manager check](../../../../docs/local-verification.md#password-managers-and-reset) verified both synthetic login pairs in a fresh profile. The owner confirmed successful Bitwarden testing after the field-matching fix. Automatic save prompts and the native suggestion picker remain untested.
