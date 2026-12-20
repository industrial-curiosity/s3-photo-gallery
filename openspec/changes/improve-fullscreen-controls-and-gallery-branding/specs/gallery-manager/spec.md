# Fullscreen media actions

## MODIFIED Requirements

### Requirement: Media actions

The gallery SHALL place fullscreen at the top right and the accessible three-dot menu at the bottom right of thumbnails. The single-item editor SHALL place its menu and fullscreen toggle together at the top right of the preview in both normal and fullscreen modes. Both menus SHALL offer Rotate left, Rotate right and Trash for active items or Restore for trashed items. In fullscreen each control SHALL have a contrasting outline and a separate hit target clear of the media and title overlays.

#### Scenario: Using thumbnail controls

- **WHEN** the user opens the bottom-right menu on a thumbnail
- **THEN** its actions remain reachable within the grid and the top-right icon opens fullscreen independently

#### Scenario: Opening and dismissing the editor menu

- **WHEN** the user opens the editor menu by keyboard or pointer and dismisses it with Escape
- **THEN** the menu closes, focus returns to its trigger and the editor stays open with the current draft intact

#### Scenario: Reviewing an original

- **WHEN** the user rotates the original, expands it, navigates or exits fullscreen
- **THEN** rotation stays centered, the controls remain anchored to the media frame, actions target the current item and drafts retain their existing navigation safeguards without a separate fullscreen text button

#### Scenario: Moving an item with unsaved edits

- **WHEN** the user chooses Trash or Restore with a dirty editor
- **THEN** the editor offers Save, Discard or Continue editing before moving the item, and continuing or a failed save leaves the draft and gallery Trash state unchanged

#### Scenario: Completing or failing a move

- **WHEN** the editor submits Trash or Restore
- **THEN** success closes the editor, updates the filtered grid and supports Undo, while failure keeps the current item open with a visible error and no false success

#### Scenario: Opening actions in fullscreen

- **WHEN** a viewer opens a photo or video directly in fullscreen or expands it from the editor
- **THEN** the three-dot trigger remains visible to the left of Exit fullscreen and opens the current item's actions without leaving fullscreen
- **AND** Download original appears only when the current library supports it

#### Scenario: Resizing the viewer with the menu open

- **WHEN** a user narrows or widens the fullscreen viewer with a long filename and the actions menu open
- **THEN** Close stays in the upper-right corner with Exit fullscreen and Item actions immediately to its left
- **AND** all three controls and the open actions remain visible and operable without horizontal scrolling or covering the filename
