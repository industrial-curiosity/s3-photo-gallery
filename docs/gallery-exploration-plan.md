# Gallery exploration plan

| Exploration | Task | Dependencies | Status |
| --- | --- | --- | --- |
| [1. Phone backup and storage cleanup](#1-phone-backup-and-storage-cleanup) | Verify backups before freeing phone space | None | Not started |
| [2. Pinch zoom](#2-pinch-zoom) | Zoom photos and videos by touch | None | Not started |
| [3. Horizontal page swipes](#3-horizontal-page-swipes) | Move between gallery pages | None | Not started |
| [4. Open original button](#4-open-original-button) | Remove the editor button | None | Not started |
| [5. Date picker movement](#5-date-picker-movement) | Keep buttons steady during date changes | None | Not started |
| [6. Mobile thumbnail sizing](#6-mobile-thumbnail-sizing) | Simplify mobile size controls | None | Not started |
| [7. Repeated videos in Auto](#7-repeated-videos-in-auto) | Prevent repeats across page boundaries | None | Not started |
| [8. Mobile reload](#8-mobile-reload) | Avoid repeated loading screens | None | Not started |
| [9. Gallery access menu](#9-gallery-access-menu) | Separate switching, locking and signing out | None | Not started |
| [10. Shortcut focus](#10-shortcut-focus) | Restore shortcuts after button clicks | None | Not started |
| [11. Tab completion for tags](#11-tab-completion-for-tags) | Accept the highlighted suggestion | None | Not started |

## How to use this plan

Open this repository in Codex and paste one prompt below into a new conversation. The order follows the issue list. Each exploration stands alone.

Use the [current specs](../openspec/specs), [active changes](../openspec/changes) and [local browser checks](local-verification.md) to distinguish expected behavior from what the code does. Use synthetic data for reproduction. Leave source, OpenSpec files and deployed systems unchanged.

Finish each discussion with the evidence, expected behavior, open decisions and the smallest next step. If the behavior cannot be reproduced, identify the missing evidence and keep the cause unconfirmed.

## 1. Phone backup and storage cleanup

```text
$opsx-explore Explore only “Phone backup and storage cleanup” in docs/gallery-exploration-plan.md. Follow the shared instructions and this section. Stop after discussion.
```

Use a disposable photo and video. Trace the [photo-copy boundary](gallery-v2.md) and [gallery storage model](gallery-design.md). Establish which phones and libraries matter, how backup starts, and what the browser can verify. Define proof that each original is recoverable before offering local cleanup. Keep failed or pending uploads on the phone. If access is limited, explain the manual steps and any synced deletion risk. Never delete media during exploration.

## 2. Pinch zoom

```text
$opsx-explore Explore only “Pinch zoom” in docs/gallery-exploration-plan.md. Follow the shared instructions and this section. Stop after discussion.
```

Trace two fingers on a photo and a playing video in the [editor and fullscreen viewer](../static-website/manager-editor.mjs). Define how the image stays anchored between the fingers and how lifting one finger affects dragging. Check that zoom leaves playback and page navigation alone. If the browser takes over, identify where the gesture is lost.

## 3. Horizontal page swipes

```text
$opsx-explore Explore only “Horizontal page swipes” in docs/gallery-exploration-plan.md. Follow the shared instructions and this section. Stop after discussion.
```

Start on a middle page of the [gallery grid](../static-website/manager.mjs). Map left and right swipes to the pager and confirm the intended surface before including any single-item navigation. One deliberate swipe should move one page. If scrolling, pinching or selecting also turns a page, isolate the conflicting gesture.

## 4. Open original button

```text
$opsx-explore Explore only “Open original button” in docs/gallery-exploration-plan.md. Follow the shared instructions and this section. Stop after discussion.
```

Locate **Open original** beside **Select item** in the [editor](../static-website/manager-editor.mjs). Scope removal to the button and identify affected [original viewing requirements](../openspec/specs/gallery-client/spec.md). Preserve selection and in-place media viewing. If another control matches the description, confirm the target before widening scope. No media deletion is implied.

## 5. Date picker movement

```text
$opsx-explore Explore only “Date picker movement” in docs/gallery-exploration-plan.md. Follow the shared instructions and this section. Stop after discussion.
```

Open the [date filter](../static-website/manager-calendar.mjs), change months with different row counts, choose a date and clear it. Identify which buttons shift and when. Define stable touch targets across those transitions. If the filter stays steady, check the [editor date field](../static-website/manager-editor.mjs) and capture the affected viewport and sequence.

## 6. Mobile thumbnail sizing

```text
$opsx-explore Explore only “Mobile thumbnail sizing” in docs/gallery-exploration-plan.md. Follow the shared instructions and this section. Stop after discussion.
```

Compare the [thumbnail selector](../static-website/manager.mjs) and [grid styles](../static-website/manager.css) at phone and desktop widths. Measure what Small, Medium and Large actually change. Explore hiding redundant choices on phones while keeping a useful grid and desktop preferences. If sizes differ meaningfully, show the differences before choosing mobile behavior.

## 7. Repeated videos in Auto

```text
$opsx-explore Explore only “Repeated videos in Auto” in docs/gallery-exploration-plan.md. Follow the shared instructions and this section. Stop after discussion.
```

Use a mixed gallery spanning several pages with page size set to **Auto**. Compare ordered item IDs across consecutive pages during and after [library loading](../static-website/library.mjs). Check [page boundaries](../static-website/manager.mjs) against a fixed page size. With stable ordering, every ID should appear exactly once. If IDs differ, distinguish similar previews from duplicate records before suggesting a fix.

## 8. Mobile reload

```text
$opsx-explore Explore only “Mobile reload” in docs/gallery-exploration-plan.md. Follow the shared instructions and this section. Stop after discussion.
```

Reload a populated gallery on a phone with an active session. Trace visible transitions from [startup](../static-website/app.mjs) through [library rendering](../static-website/library.mjs). Aim for one uninterrupted path to a usable grid that stays visible as more results arrive. If repeated loads are hard to reproduce, compare cold and warm reloads in a browser tab and installed app. Preserve access checks.

## 9. Gallery access menu

```text
$opsx-explore Explore only “Gallery access menu” in docs/gallery-exploration-plan.md. Follow the shared instructions and this section. Stop after discussion.
```

Inspect the [menu](../static-website/index.html), [session handlers](../static-website/app.mjs) and [access requirements](../openspec/specs/gallery-access/spec.md) with one and multiple configured galleries. Show these actions in order.

1. **Switch gallery** returns to sign-in if no other gallery is configured. Otherwise, open a dialog listing the other configured galleries with an **Add new gallery** option.
2. **Lock** clears tab sessions but retains explicitly remembered keys.
3. **Sign out** uses **Forget** for the current gallery only. Keep the existing confirmation. On confirmation, remove that gallery’s saved connection, remembered credentials, manual duplicate links and cached data from this device, and end its sessions across tabs. The connector key remains valid.

Check each action after reload and in a second tab. If signing out affects another gallery or leaves the current gallery accessible, trace which gallery ID the action passes to Forget.

## 10. Shortcut focus

```text
$opsx-explore Explore only “Shortcut focus” in docs/gallery-exploration-plan.md. Follow the shared instructions and this section. Stop after discussion.
```

Click buttons in both the [editor and fullscreen viewer](../static-website/manager-editor.mjs), then use a shortcut without clicking the background. The clicked button should release focus so the shortcut works immediately. Preserve intentional focus in fields and dialogs and visible keyboard navigation. If a shortcut fails, trace the focused element and event handler after the click.

## 11. Tab completion for tags

```text
$opsx-explore Explore only “Tab completion for tags” in docs/gallery-exploration-plan.md. Follow the shared instructions and this section. Stop after discussion.
```

Type a partial tag in the [tag editor](../static-website/manager-editor.mjs) until a suggestion is highlighted. Tab should commit that suggestion once and keep focus in the tag input. Verify normal Tab navigation when nothing is highlighted. If focus escapes, trace the order of key handling, selection and blur. Check the shared category field for unintended changes.
