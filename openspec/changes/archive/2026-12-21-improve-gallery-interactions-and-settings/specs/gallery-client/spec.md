# Gallery shell and settings

## ADDED Requirements

### Requirement: Library menu and responsive header

The connected header SHALL replace the standalone lock button with an accessible hamburger menu containing Settings first and the active library's name with Lock and a padlock icon last.

#### Scenario: Opening and dismissing the menu

- **WHEN** a user opens the menu by keyboard, pointer or touch
- **THEN** the expanded state is announced, both actions fit within the viewport, Escape returns focus to the trigger and clicking outside dismisses the menu

#### Scenario: Switching and locking

- **WHEN** the user switches from personal to Family with the existing library selector and invokes Family · Lock
- **THEN** the usual unsaved work guard applies, cancellation preserves the session and confirmed Lock clears all tab session keys and returns to setup with remembered credentials handled as before

#### Scenario: Opening the library menu beside a scrollbar

- **WHEN** a user opens the library menu while a vertical scrollbar occupies layout space or overlays the right edge of the page
- **THEN** the library selector, storage total, menu trigger, Settings and named Lock action remain fully visible and operable clear of the scrollbar without horizontal scrolling

#### Scenario: Widening the window while zoomed in

- **WHEN** the user widens a connected gallery from 768 to 3840 CSS pixels at normal scale or with pinch zoom active
- **THEN** the library menu button stays inside the visible window before the user clicks or focuses it
- **AND** resizing or panning horizontally with the menu open keeps Settings and Lock visible and operable

#### Scenario: Narrow header

- **WHEN** a long library name, storage total and update notice share a 320 CSS pixel wide window
- **THEN** the brand, selector, usage and menu remain reachable with space at both edges and no horizontal page scroll

### Requirement: Settings and About

Settings SHALL open a themed modal with an immediately applied “Autoplay videos with sound” checkbox enabled by default and an About section.

#### Scenario: Changing the playback default

- **WHEN** the user disables sound, closes Settings and reopens the site or switches libraries in the same browser profile and site
- **THEN** the setting remains off until enabled again and newly opened videos autoplay muted in both views without sharing library data

#### Scenario: Browser storage unavailable for the preference

- **WHEN** the browser refuses to save the preference
- **THEN** it still applies in this tab, the dialog explains the limitation and the user can retry by changing the setting again

#### Scenario: Viewing About

- **WHEN** Settings opens
- **THEN** the gallery's film logo, S3 Photo Gallery name, displayed release version, support message and donation action appear in the gallery theme without loading third-party content

#### Scenario: Supporting development

- **WHEN** the user activates the donation link
- **THEN** https://industrialcuriosity.com/p/donate opens in a new tab without a referrer, opener or gallery parameters and checkboxes and gallery state remain intact

#### Scenario: Closing Settings

- **WHEN** the user navigates the modal with the keyboard and closes it using Escape or Close
- **THEN** focus stays within the modal until dismissal, gallery shortcuts do not fire and focus returns to the menu trigger
