## 1. Viewer and assets

- [x] 1.1 Create the looping film SVG and connect the loading status to original photo and video readiness in the working copy.
- [x] 1.2 Remove the reduced-motion logo substitution from manager.css and keep icon.svg unchanged.
- [x] 1.3 Delete the root ic-loader.html and ic-loader.gif exports. Ensure the final project changes include loader.svg and exclude the staged IC animation while preserving unrelated work.

## 2. Documentation

- [x] 2.1 Record original loading feedback in CHANGELOG.md.

## 3. Verification

- [x] 3.1 Update tools/browser-check.mjs to expect loader.svg in both motion settings and verify that the asset loads in the editor and fullscreen.
- [x] 3.2 Exercise delayed photo and video readiness, renewal, terminal failure, reopening, cancellation, navigation and stale results after changing libraries.
- [x] 3.3 Run npm run build, npm run test and npm run test:browser. Check the versioned asset and offline shell, inspect the animation loop and verify unchanged branding and thumbnail behavior.
