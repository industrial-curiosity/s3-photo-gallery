# Viewer controls and website assets

## Context

The editor already created an Item actions menu in both views. The reported symptom was a missing control. The original cause was not reproduced independently. Existing authorization, release retention and publisher trust rules still apply.

## Goals / Non-Goals

Make fullscreen actions easy to find and give the gallery a consistent identity online and offline. Keep the current action handlers, media layout, library isolation and update flow. Native operating system video controls and changes to download support are outside scope.

## Decisions

- Group the existing menu and toggle in a single top-right flex container above the media. In fullscreen the group moves into the header before Close. The filename yields space to the controls and the open menu aligns below its trigger, clear of the title. Returning to the editor restores the group to the preview. Fullscreen uses dark backgrounds, light outlines and safe-area offsets. Reusing the menu keeps rotation, Trash or Restore and capability-dependent downloads bound to the current item without a second action implementation.
- Use one scalable teal and ivory film mark for the title, favicon and manifest. Separate raster variants would require keeping multiple designs synchronized.
- Replace the welcome screen’s inline stack of photos with the same versioned SVG above “Your photo libraries”. Use a compact mark on phones to keep connection controls close. Place “powered by” outside the publisher link beneath the introduction. Share the masthead link styling and local image so only the welcome screen gets the prefix.
- Bundle the supplied [publisher image](https://industrialcuriosity.com/images/site_icon.png) with the versioned shell. A remote image would make every self-hosted load dependent on the publisher. Only activating the credit opens the public home page in a separate tab with no opener or referrer. No gallery data is added to the link.
- The build and release cleanup recognize the exact publisher PNG filename. A wildcard for all PNGs could make unrelated objects eligible for cleanup. Existing release protection and retry rules cover the new file.

## Risks / Trade-offs

- Busy or dark originals can obscure controls. Check separate hit targets on photos and videos, including portrait and short landscape views.
- A bundled publisher image can become stale. Refresh it deliberately in a future website release. If the external site is unavailable the gallery remains open.
- An incomplete precache must leave the previous complete shell available. Subsequent update checks can retry installation.

## Migration Plan

After review and separate deployment authorization, publish the website through its existing release process. Verify the new build stamp and both entry paths to fullscreen. To roll back, republish the previous known-good website. No API deployment, catalog migration, producer handover or connector changes are required.

## Open Questions

None for the recorded scope. Production deployment has not been requested.
