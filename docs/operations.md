# Operating a gallery

**Self-host the entire application.** Use a reviewed checkout on an origin dedicated to this gallery. No publisher account or trust policy is required. The optional public PWA at photos.industrialcuriosity.com is a convenience for people who trust the publisher. Current or future code served there could access unlocked keys, cached media and private libraries. Installation does not change this risk.

## Build locally

Use Node 24 with npm, AWS CLI credentials for the intended owner profile and a CDK-bootstrapped target account and region for deployment. Build from the repository root. The browser wrapper uses an isolated synthetic library. Its first run needs Playwright Chromium installed.

```sh
npm ci
npm run build
npm test
npm run test:stacks
npx playwright install chromium
npm run test:browser
npm run benchmark
```

The stack test synthesizes all three topologies using synthetic settings. The benchmark measures local indexing and search only. Keep the generated .gallery-build directory private. Deploy only the intended asset sets through CDK.

## Prepare the owner account

Use photo-copy’s v2 setup for a separate private bucket and table in one region. Use separate credentials that deny legacy writers. Alternatively, create an empty library with the gallery setup tool below. The gallery does not convert legacy catalogs. See the [producer contract](gallery-v2.md) for schema and readiness checks. Media without verified previews displays a placeholder.

## Phone backup

**Access and cost.** Each valid connector key can upload and change shared settings when `api.uploads` is true. Review trusted origins first. The publisher can read selected files and queue details and incur AWS charges. Stored versions, incomplete parts, transfer, verification reads, requests and compute can cost money. Video size is at the owner's discretion within device and service limits. A phone also uses storage, power and network data.

**Existing library.** Add `"uploads": true` inside the existing `api` object in the private configuration file. Keep the bucket, table, library, prefix, generation and verifiers unchanged. Confirm the owner profile can call STS, check the bucket owner and describe and read the table. Follow the deployment steps below. Omitting the flag preserves browsing without upload routes.

**New library.** Start in the repository root with the intended AWS profile active. Choose an unused file outside source control if gallery.local.json already exists. Run this local command.

```sh
npm run discover:api-config -- --new gallery.local.json
```

Enter a unique stack name, 12-digit account, region, library, prefix and comma-separated exact HTTPS origins. Keep the generated configuration and private key file together and private. When ready to deploy, run `npm run deploy:api -- gallery.local.json`. Review both stack changes. The tool creates retained versioned private storage and a protected on-demand table, checks Browse and conditionally initializes CONTROL. It needs permission to inspect CloudFormation and insert the initial row. It records generated names before deploying the API. If interrupted, rerun with the same file and profile. Investigate any binding conflict before continuing. Never reset CONTROL. Use `npm run connect:api -- gallery.local.json` to retrieve the endpoint and matching key file.

**Direct transfers.** Review the managed CORS rule for the exact website origins. Enable GET, HEAD, PUT and Range, Content-Type and x-amz-checksum-sha256 request headers. Expose Accept-Ranges, Content-Length, Content-Range, ETag, x-amz-version-id and x-amz-checksum-sha256. Check earlier matching rules. Declining leaves manual configuration possible. Review readback before testing. Fresh storage aborts incomplete multipart uploads after seven days under the library's media/ and thumbnails/v1/ prefixes. On shared buckets review the impact on other writers before adding equivalent rules. Avoid expiration of completed objects. An interrupted initiation can leave untracked parts until lifecycle cleanup.

**Updating an existing installation.** Deploy the owner API first, then publish the website and refresh the PWA. Older clients can still send offset-bearing capture dates. If a client tries to create an undated record, refresh and choose the same file to resume with the new date rules. Existing library entries stay unchanged. You can correct older undated entries individually.

**Back up photos and videos**

1. Publish the matching website release and connect to the library. Open **Library menu → Phone backup → Choose files**. The gallery checks only what you select. If a file cannot be read, save a local copy and choose it again. Choosing again replaces the current selection.
2. Check the count and size, uncheck any files you want to skip and choose **Back up files**. Keep the window open. You can pause, cancel or retry beside each file. To resume later, reopen **Phone backup** and choose the same file if prompted.
3. Look for **Backed up** or **Already backed up** beside the file. **View in gallery** opens that item even if filters hide it or an unknown capture date places it last. Close the viewer to return to the list.

**Check the date.** The row shows the camera date when available. **Time zone unknown** preserves the recorded local clock reading. Otherwise the PWA estimates the date from other embedded metadata, a camera filename such as `IMG_20240406_134522.jpg`, or finally the file modification time. That last value could be the time of a download or export. If no usable time exists, enter the local date and time and choose **Use this date**. You can back up other files while one awaits a date.

To correct a date after backup, choose **View in gallery → Exit fullscreen → Edit date**. Enter the date, time and offset, for example `2024-04-06T13:45:22+02:00`, and choose **Save**. Selecting the same file again preserves your correction.

Phone backup works on up to two different files at once. Other files wait in the queue. If the library is already saving the same file, choose **Retry check** shortly. Other files can continue. Only one tab manages each library’s queue to avoid sending the same work twice.

**Previous activity on this device → Failed attempts** shows the file, local time, step and available reason even after a successful retry. A storage or library response code describes what that service reported. It may leave the underlying cause unknown. A preview failure alone does not mean the original failed. Clearing history also removes failed attempts from selected and queued items while keeping the work itself. Choose the files again to check their current status. **Clear previous activity** removes local records. Browser storage can be evicted and the library can recover only jobs it received.

For missing previews, check **Settings → Shared thumbnails** and retry on a device that can decode the file. Settings affect new work. Review saved values beside edits after a conflict and save again only to replace them.

**Optional cleanup.** Choose **Free up space** while online. The guide automatically checks whether you can still open the stored files. Use **Check backups again** if you switch away and return. Inspect the original and compare all intended components manually. Keep unverified files, uncertain conversions, paired assets and missing originals. A phone may supply a smaller export. Deleting from Photos with iCloud or a synced Google Photos library can affect other devices and cloud copies. Use the device's own controls only for individually matched items. Avoid bulk free-space operations. Select again to recheck. The gallery cannot measure actual space freed.

**Recovery and rollback.** Stop affected clients first. For a lost or revoked key use the deployment profile and the public 16-character key ID from the verifier map. The first command lists unfinished jobs and the second reconciles one. Substitute the actual identifiers. An unclaimed transfer is cancelled. A claimed completion can publish verified data, including after uploads have been disabled. Rerun until cleanup finishes. Investigate conflicts and retain any unmatched bytes. Never delete a lock by age.

```sh
node tools/recover-upload.mjs gallery.local.json KEY_ID
node tools/recover-upload.mjs gallery.local.json KEY_ID OPERATION_ID
```

Remove a compromised verifier immediately and redeploy. Part links can work for five minutes but cannot publish. To roll back, disable uploads and redeploy, reconcile jobs using the owner profile and review removal of managed PUT CORS. Retain other bucket rules, objects, receipts and storage stacks. Older clients can browse. Use [isolated acceptance checks](local-verification.md#phone-backup-acceptance) before depending on any backup.

## Discover and deploy a library API

Use this path when the website is already hosted. Set `AWS_ACCOUNT_NO` in `.env` and activate the matching AWS profile. In photo-copy, connect the v2 catalog, then open **Storage setup → s3-photo-gallery API settings**. Use **Refresh gallery settings** if you changed libraries. Review **Allowed gallery website origin** and enter your trusted HTTPS origin, for example `https://photos.industrialcuriosity.com` if you accept the hosted-code risk. Copy **Full API configuration (JSON)**.

Photo-copy provides every library setting needed for `gallery.local.json`. The JSON includes the bucket, table, prefix, library, **catalogId**, **generation** and allowed origins. Photo-copy reads the catalog identity and generation for you. The AWS region is visible in Storage setup and supplied separately from the JSON.

```sh
npm run discover:api-config
```

Choose a new stack name unique in your account and region (default `family`), enter that region and paste the entire JSON when prompted. Discovery runs locally without scanning AWS. It fills the empty verifier map, saves the API stack in the ignored `gallery.local.json` and writes the private key to `connector-*.key`. Move the key to secure storage outside the checkout. Anyone with this key can read, edit and permanently delete trashed files in the library. Keep it out of configuration, command arguments, URLs and logs.

For an existing configuration, skip discovery. Run the following and accept the default file or enter a path.

```sh
npm run deploy:api
```

To specify the file directly, use this equivalent command.

```sh
npm run deploy:api -- gallery.local.json
```

The wrapper builds, runs a template diff and requests CDK approval for changes. Review the account, region, stack name, permissions and origins before approving. It accepts one API-only stack per file and sets `GALLERY_CONFIG` only for its child processes. After a successful CDK deploy, even with no stack changes, the wrapper checks the media bucket using the AWS CLI and the configured account as expected owner. The deployment profile needs `s3:GetBucketCORS` and, to apply a change, `s3:PutBucketCORS`. The Gallery role can read media, list versions and delete individual versions under the bound library paths.

If prompted, review the bucket, account, origins and proposed rule. Enter `y` to put the stack-named rule first, replacing any previous rule with that ID. The rule applies to the whole bucket and takes priority over later matching rules. Other rules retain their relative order. S3 replaces the full CORS configuration, so avoid concurrent changes. The wrapper checks again before writing and verifies the result. Press Enter to leave the bucket unchanged and configure it manually. If the check fails, correct the problem and rerun `deploy:api`. The stack remains deployed. Removing the stack leaves the rule in place.

The command shows your connection details after deployment. [Connect the library](#connect-and-test). Do not append `/v2`.

For another library, use a distinct stack name and a private path such as `npm run discover:api-config -- ../second-library.json`. Pass that same path to `deploy:api`. Discovery refuses to overwrite files. Custom filenames may be tracked by Git. For manual setup or rotation, `npm run key` prints the verifier map and saves a new key separately.

## Configure stacks

Set AWS_ACCOUNT_NO in .env using .env.template as a guide. With GALLERY_CONFIG unset, [lib/stacks.json](../lib/stacks.json) selects the publisher’s website only. Publishing requires access to the existing public Route 53 zone for industrialcuriosity.com. Check that photos is available and that your AWS profile matches the target account before deployment.

```sh
npm run deploy:website
```

The command builds the PWA, deploys S3PhotoGalleryStack-Cert-prod-us in us-east-1 for DNS-validated TLS and deploys S3PhotoGalleryStack-prod-us for hosting. It creates a private website bucket, CloudFront distribution, photos alias and [release retention resources](#costs-and-rollback). Read SiteOrigin in the stack outputs. The root domain is excluded. No connector, API or photo storage is required to publish this site.

For another managed domain use the same top-level domainName, subdomainNames and isNakedDomainTarget fields with your own zone and account. Set isNakedDomainTarget to true only when you intend to point the zone apex at this site. The template's legacy corsOrigin field does not grant gallery API access. API-only origins must be explicit.

For a combined deployment with both a new site and API, use an ignored gallery.local.json shaped like this example. Substitute real non-secret settings and replace the entire verifiers object with the generated map. Each top-level name creates one stack. Use a different name and verifier for each library.

```json
{
  "family": {
    "account": "{{AWS_ACCOUNT_NO}}",
    "region": "us-east-1",
    "site": {},
    "api": {
      "bucket": "example-private-media",
      "table": "example-gallery-v2",
      "prefix": "photo-copy",
      "library": "personal",
      "catalogId": "replace-with-control-id",
      "generation": "1",
      "verifiers": { "replace-id": "replace-digest" }
    }
  }
}
```

Omit api for a site alone. Omit site for API only and set api.origins to an array of exact HTTPS origins without trailing slashes. For instance, add https://photos.industrialcuriosity.com only after accepting the hosted-code risk. A combined deployment automatically includes its own origin. To reuse an existing certificate instead of automatic provisioning, specify site.domain, site.zoneName, site.zoneId and site.certificateArn for a matching us-east-1 certificate. Use either site or the top-level managed domain fields per stack. Verify DNS ownership and check for an existing record before creating the alias.

```sh
export GALLERY_CONFIG=gallery.local.json
npx cdk synth
npx cdk diff
```

Review the account, region, imported resource names, key digests, IAM boundaries, CORS origins and replacements. After explicit deployment approval use `npx cdk deploy S3PhotoGalleryStack-family` with the chosen profile. Record SiteOrigin and Endpoint outputs. Do not add /v2 to the endpoint. For API-only deployment use the exact preconfigured site origin.

## Connect and test

Already deployed? From the gallery repository root, with the same AWS profile active, run:

```sh
npm run connect:api
```

This reads `gallery.local.json`, checks the account and retrieves the deployed endpoint with the AWS CLI (`cloudformation:DescribeStacks`). It makes no deployment or key changes. For another configuration use `npm run connect:api -- other.json`. If you moved the key, supply its path as well, for example `npm run connect:api -- gallery.local.json ~/private/family.key`. The command checks the local key against the configuration's verifier. It cannot recover a deleted secret.

Open the trusted website shown. In **Connect a library**, choose **Add a library**, use the suggested **Display name** or your own, and paste **API endpoint** exactly as printed. On macOS, return to the terminal and answer `y` to copy the key, paste it into **Connector key**, then clear the clipboard. Otherwise copy the full contents of the indicated file into **Connector key**. Choose **Open library**. You should see the library timeline.

If you use a password manager, save a login for the gallery website with **API endpoint** as the username and **Connector key** as the password. Use one login per endpoint. Check the filled endpoint, give the library a display name and choose **Open library**. Autofill leaves **Remember key** up to you.

If you skipped the CORS update or used CDK directly, merge a rule like the following into the existing media bucket CORS configuration, retaining other consumers. Replace the example origin with SiteOrigin. The owner API handles preflight. A browser may send Range when seeking video.

```json
{
  "AllowedOrigins": ["https://photos.industrialcuriosity.com"],
  "AllowedMethods": ["GET", "HEAD"],
  "AllowedHeaders": ["Range"],
  "ExposeHeaders": ["Accept-Ranges", "Content-Length", "Content-Range", "ETag"]
}
```

Verify DNS, TLS, intended and denied origins and API authorization before connecting. Open the site, enter the display name, Endpoint and contents of the key file. Confirm the library opens and test one thumbnail, a playback seek and a reversible title edit. Confirm a second writer can read the edit and cannot silently overwrite it. Test a revoked key and a second library. Check the network panel for unexpected origins. Gallery Trash and migration Trash are independent.

## Review and edit media

Browsing requires a connection. Earlier versions could open some cached libraries offline. Now the installed gallery shows **Offline** and pauses browsing until it can check the library again. Keep the tab open to retain unfinished edits. If prompted, unlock the library or retry the connection.

Use **Album** to type any part of a name. Press Down or Up to highlight a result and Enter to choose it, or tap a match. Escape cancels typing. **Clear album** returns to all albums without resetting other filters. Photos and videos start in descending capture order. To use numbered album order, choose **Album + number** under **Filters & sort** and set the direction to ascending.

Back and Forward restore committed filters, sorting and position. Search terms and labels appear in the address bar and may remain in browser history or site access logs. Check the address before sharing it. A link applies to the library you unlock. It grants no access.

Choose **All media**, **Images** or **Videos** in the toolbar. This choice works with the other filters and stays with the library in this tab. Video length appears at the bottom center of the thumbnail when available. The browser can read part of each visible video to find its length. These reads can incur transfer costs. Unsupported videos may have no length label.

Use **Per page** above or below the grid to choose Auto, 20, 50 or 100 items. Auto fills complete rows based on thumbnail size and available width. Medium thumbnails shrink on phones before dropping a column. Both pagers show the visible range and total. Jump to a position using the first item number, starting at 1. The last page can overlap the previous one. **Filters & sort** includes **Untagged** and **Uncategorized**. Choose both to find items missing both labels.

While the library checks for unfinished work or receives updates, you can keep paging with the buttons or arrow keys. Unchanged previews stay visible. During sync, both pagers show the first position actually on screen. A tab saved at position 81 can temporarily show position 21 while only 40 matches are available at 20 per page. Position 81 returns as more items arrive. Paging, jumping, dragging the slider or changing the page size replaces that target immediately. New arrivals can change which items occupy those positions. **Select page** selects the displayed items.

Under **Filters & sort**, enter a capture day such as `2018-04-12` and press Enter or leave the field. You can also use **Calendar**. **From** and **To** include the chosen day in the photo’s original offset. Either can stand alone. A blank calendar starts at the other endpoint when possible. Use the arrows to move by day or week and Page Up or Page Down to move by month. Press Enter or Space to choose. Escape, Cancel or a click outside leaves the filter alone. **Clear** removes just that endpoint. Undated items appear only when both bounds are blank. Invalid text leaves the last valid filter in effect.

Click a thumbnail to view the original and edit its details or use the fullscreen icon directly. On thumbnails, fullscreen is at the top right and the three-dot menu is at the bottom right. In the editor and fullscreen, both controls sit together at the top right. Use Left and Right to page through the grid or move between originals. At 1×, fullscreen fits the entire original to the browser window without cropping or stretching. A difference in aspect ratio can leave space at the sides or above and below. **Original** shows the pixel dimensions reported by the browser, independent of the display size. In fullscreen, press Space or use the checkbox above the playback controls to toggle selection.

In Library or Trash, open a photo or video in the editor or fullscreen. Point at a detail and scroll up over the picture to enlarge it up to 10× the fitted size. Hold the primary mouse button and drag to explore the enlarged picture. Scroll down to return to the centered 1× view. Zooming and dragging leave the original, your selection and any unsaved edits unchanged.

Switching views or resizing the window keeps your zoom level and the same detail in view. If an edge prevents centering that detail, the viewer moves as close as possible. Opening another item, reopening the viewer or successfully rotating the picture resets the view to 1×.

Videos try to play inline with sound. If the browser blocks autoplay, press **Play**. At any zoom level, quickly click the video picture to pause or resume, or to replay a finished video. Dragging or holding the mouse button leaves playback unchanged. You can zoom during playback or while paused. Switching views keeps the current position, sound and pause state.

At 1×, use the browser’s video controls. Scroll over the picture away from the controls to zoom in. A fixed bar then lets you play, pause, seek, mute and adjust volume. On devices that manage volume themselves, use the device buttons. Move the pointer, tap the picture or focus a control to reveal the bar. It stays visible while paused or focused. Return to 1× for browser features such as playback speed or picture-in-picture where available.

Both menus let you rotate, move to Trash or restore. Escape closes the menu and keeps your draft. If you have unsaved changes when moving an item, choose **Save**, **Discard** or **Continue editing**. A failed move leaves the editor open. If the browser cannot display the format, try **Open original**. Opening an item loads the original even if its thumbnail is missing. Cache misses can incur transfer charges.

### Settings and About

Open **Library menu** in the header and choose **Settings**. Check the library name, then enable **Cache original photos on this device** only on a trusted device. This is off by default and independent of metadata and previews. The editor and fullscreen viewer can reuse opened photos up to 10 MiB for 24 hours from the first download. Space limits can evict them sooner. Videos, **Open original** and **Download original** always use signed links.

The site and other users of this browser profile can access stored bytes. Expired photos are cleaned up when the app runs. Turn the option off to remove cached originals for this library. Do this before reverting to an older release that lacks expiry checks. **Forget** removes all local data for that connection.

Under **General settings**, turn off **Autoplay videos with sound** to start future videos muted in the editor and fullscreen. The setting applies immediately across libraries on this site in this browser profile. If saving fails, it lasts in this tab until reload. Allow site storage and change the setting again to retry.

**About** shows the installed version. **Donate** opens Industrial Curiosity in a separate tab. Press Escape or choose **Close** to return to the gallery.

### Download an original

Choose **Download original** from the three-dot menu on a thumbnail, in the editor or in fullscreen, including in Trash. A photo captured on 15 March 2024 with saved title Sunset and source name IMG_1.jpg suggests `20240315 Sunset.jpg`. Unsaved edits stay in the editor. Missing dates omit the prefix and blank titles use the source name. The gallery replaces unsafe characters, shortens long names and preserves the original bytes, including the original orientation.

If preparation fails, reconnect if offline and choose **Retry download**. Once the browser takes over, check its downloads list for completion or transfer errors. Start another download for a fresh link. Each attempt can incur API, catalog, S3 read and transfer charges. Keep links private because they grant temporary access and include the filename.

### Roll out or reverse download support

Obtain explicit owner approval before any deployment or live migration. No migration is needed. Upgrade the [library API](#discover-and-deploy-a-library-api) first. Reconnect and confirm that the authenticated `GET /v2/library` response includes `download-original`. Publish the versioned site assets followed by the entry page and service worker. Older sites ignore the capability. Older APIs omit the action on reconnect.

To roll back, rebuild the previous site with a fresh release stamp, republish its assets, entry and worker, then restore the previous API if needed. If the API rolls back first, signing can fail until you reconnect. Existing viewing and preview actions remain available.

### Edit labels together

Ctrl-click a thumbnail or caption (Command-click on macOS) to toggle one item. Shift-click a thumbnail, caption or checkbox to add every item between your last individual grid selection and that item, including both ends. You can page in either direction first. Only matches present at the time are included. After a reload or library switch, select a new starting item.

Select up to 640 items across pages using the grid checkboxes or **Select item** in the editor. The same tab restores your selection when you reopen the library. Changing filters or sort order clears it. Once indexing finishes, **Select all matching items** freezes the current multi-page results. Uncheck individual items or deselect pages to exclude them. Clear and select again to include new arrivals. Duplicate linking is limited to 640. When a selection edit removes matches, the gallery returns to the first selection position or the last full page.

Choose **Edit labels**. The form now starts with shared values. Saving clears the completed selection, including items that already matched. A partial save keeps failed items selected for retry. Canceling or rejecting a save keeps your selection.

- A shared category can be cleared or replaced. Leave a mixed category blank to keep each item's category.
- Solid tags appear in the field and apply to all items. Remove one from the field to remove it from all. Separate additions with commas. Escape a literal comma as `\,` and a backslash as `\\`.
- Faded tags belong to some items. Leave them alone to preserve those memberships. Click a faded tag once to add it to all selected items. Click it again to remove it from all.

For example, if two photos have **coast** and only one has **sunset**, adding **holiday** gives both photos **coast** and **holiday**. The photo that had **sunset** keeps it. Reopen the selection to check the shared and faded tags. **Undo** restores the previous values of saved items.

### Follow a large edit

Labels, Trash and Restore show saved, unchanged and failed counts. A request can be rejected before its items run. Review refreshed values before retrying rejected and untouched items. Through 1,280 selected items, Undo covers confirmed changes together. Above that number, confirmation is required and the first successful change clears Undo and Redo. History stays in the current tab and another tab’s edits can invalidate it.

Keep the library open while saving. If disconnected, reopen the same connection to resume cached work. Without caching, closing loses recovery. Refresh and check what changed before starting again. A full edit of 50,000 changed items needs at least 5,000 batch requests plus catalog reads, writes and receipt storage. Finish pending edits and close older editor tabs before rolling back. Reopen the compatible release to recover interrupted work. Rollback preserves confirmed cloud edits.

### Delete permanently

Open **Trash** and choose **Delete permanently** from an item's menu, or select items and choose **Delete selected permanently**. **Empty Trash** includes every trashed item in the connected library, even on other pages or hidden by filters. Check the library, count and estimated size before confirming. There is no undo. Items changed or restored before deletion starts are skipped.

Deletion removes the cloud original and previews across all albums, including retained versions. The estimate excludes older versions. Local photo-copy files remain and can be imported again. Keep the gallery online until cleanup finishes. Open **Deletion** for progress and use **Retry cleanup** after resolving a failure. Reopen the same connection to resume work. Clearing browser data can lose selections that have yet to reach the server.

Use your usual connector key. After updating both the [website and owner API](gallery-design.md#permanent-deletion-from-trash), reopen the library. Ordinary key rotation also transfers access to unfinished cleanup. Stop older photo-copy writers before deleting and keep them stopped until cleanup finishes. A writer that ignores the lock can recreate files during deletion.

### Review duplicates

Select two or more active items and choose **Mark as duplicates**. In **Duplicates**, linked groups appear alongside automatic content matches. Select linked items again to remove their mutual links. Links to other items and automatic matches still apply.

Manual links stay in this browser. With caching off, closing the library loses those links. **Forget library** removes stored links for that connection. Links do not change the media or sync to photo-copy or other devices.

## On-device data and rotation

The gallery saves each display name and API endpoint in local storage even when caching is off. Each tab remembers its own library. Reloading an open gallery resumes that library after the trust and access checks, even if another tab switched libraries. A disconnected tab waits for the library check before resuming. A fresh tab defaults to the last library opened in this browser. With multiple libraries, use the header menu to switch. The hosted site's trust confirmation stays in local storage until you clear site data.

By default, connector keys stay in session storage and survive reloads in this tab. Choose **Library menu** and then the active library’s **Lock** action to return to setup. Lock clears all session keys in the tab and keeps the library selected at setup across reloads. If the API rejects an unencrypted saved key, enter a replacement and choose whether to remember it again. To keep a key between sessions, select **Remember key** and enter a passphrase of at least 10 characters. The gallery saves the encrypted key and asks for the passphrase when you next need to unlock it. You can instead explicitly accept the risk of saving the key unencrypted. **Anyone using that browser profile can reopen a library with an unencrypted key, even after Lock.**

Other code on this origin can read cached metadata, previews and original photos. On shared devices leave **Remember key** and both caching options off. Browsing and saving require connectivity. Complete pending batches before using **Forget library** to remove the connection, saved key and cached data across tabs. A copied credential remains usable until revoked.

### Reset a forgotten passphrase

1. Select the encrypted library on this device. If it is open, choose **Lock** first.
2. Choose **Reset passphrase**. Check the saved API endpoint, enter the current connector key and choose **Verify key**. After key rotation, use the replacement key accepted by this library.
3. Enter a new passphrase of at least 10 characters and choose **Save and open library**. After the next **Lock**, use the new passphrase.

Verification requires a connection to the library. Canceling or failing verification leaves the old encrypted key intact. Reset replaces the encrypted key in this browser profile and keeps the library’s settings, cached data, duplicate links and pending work. It does not issue or revoke keys or sign out other tabs.

### Key rotation

If the private key is lost, generate a replacement with `npm run key`. Copy its printed verifier into the API configuration and remove the lost key’s verifier. Run `npm run deploy:api -- gallery.local.json` to apply the change. Keep the new private file secure.

For planned rotation, generate another key, add its verifier alongside the old one, review and deploy the update, and connect with the new key. Remove the old verifier, deploy again and verify denial. Existing signed links may work for up to 15 minutes. If a device is lost, revoke immediately. Never reuse a key across libraries.

## Costs and rollback

Owners pay for S3 storage, reads and transfer, DynamoDB reads, transaction and index writes, API requests, Lambda, logging and website delivery. Budget separately for full original verification and backups. The first snapshot reads every metadata row. Receipt and change history grow with writes. Confirm regional charges before load tests.

Each build replaces the generated files in `.gallery-build/assets` and `.gallery-build/release`. CDK packages one build. It uploads `/v/<tag>/` and `sw-<tag>.js` and records the previously published tag from `release.json` before publishing `index.html`, `sw.js`, `release.json`, `app.webmanifest` and its SVG and PNG icons. After publication, cleanup keeps the current and immediately preceding published releases. It removes older recognized assets and abandoned uploads. The first publication without a previous tag and repeat publications of the same tag skip deletion. This uses no age limit and leaves S3 Versioning unchanged.

Before approving a website deployment, review the two custom resources, their Lambda handler and CDK provider, roles, policies and logs. The handler lists website prefixes, reads the release manifest and can delete versioned website assets and workers. Keep unrelated files outside these paths. Budget for deployment-time Lambda, S3 requests and logs. API-only stacks do not run cleanup. If cleanup fails, check the deployment events and bucket permissions, allow rollback to finish and verify the served manifest before retrying. Rebuild a compatible Git revision with a fresh build stamp to roll back.

Online galleries check at launch and on return or reconnection with a shared 30-second cooldown for resume checks. Visible tabs also check every six hours. Once installation completes, outdated visible tabs reload automatically. Finish or discard drafts and resolve interrupted operations to let the update proceed. Offline tabs wait for connectivity. Tabs opened before this feature shipped may need one manual reload. If an installation still serves the previous cached page, open `/?refresh=1` on the same origin. Saved connections and site trust persist.

For catalog rollback freeze both writers, preserve a backup, reconcile intervening writes and restore only a verified compatible binding. Removing the gallery stack leaves imported data intact. Review retained site storage, DNS and CORS separately.

## Library storage

The header counts current originals and v1 thumbnails, including Trash and unreferenced objects under those paths, across all filters. It excludes old versions, unfinished uploads and unrelated paths. Focus, hover or tap the total for decimal subtotals, measurement time, age and status. Black fades to pale grey between two and fifteen minutes. The ≈ mark uses observed size changes and the last mean thumbnail size when available. Direct object changes, concurrent uploads and silent removals can wait for the next measurement. This is a storage measurement, not a bill.

Visible online galleries share a measurement for 15 minutes. Hidden or closed galleries stop requesting pages. An outstanding request can finish. A scan of 50,000 originals and 100,000 thumbnails with full pages costs 150 S3 list requests and 15 API advances plus Lambda and DynamoDB work. No files are downloaded to measure storage.

Deploy the approved owner API and exact listing grant before publishing the site. Older APIs omit the indicator. If unavailable, check connectivity, the two listing prefixes and the table permissions. The previous total stays visible during retry delays of one to fifteen minutes. Roll back the site before reverting the API and grant. Inert summaries need no migration. Only after explicit deployment approval, compare a separate test library of known sizes in two tabs, check that the second reuses the total and verify no further listing requests with both tabs closed.

### Phone pickers, sharing and preview recovery

Phone backup keeps Choose files and Back up files as separate steps. In Photo
Library look for Albums. Browse device files opens an unrestricted chooser:
Android may expose DCIM/Camera or Pictures; iPhone Files exposes saved copies.
Some browsers show the same provider for both choices. Save a copy to Files if
needed, but an export can change bytes. Canceling preserves the current selection.

Install only a website publisher you trust. Supporting Android installations can
receive Gallery → Share → S3 Gallery. A share is a multipart POST to the website:
if worker interception fails, its bytes may reach the website host before you
choose a library, even if that host rejects POST. In-app selection avoids that
extra POST and does not need installation. Share registration may lag updates.
On Android, try sharing one local JPEG from Files and expand the full app list.
Look for **S3 Gallery**. Links, text and other documents are outside the registered
types. In Chrome, open `about://webapks` and look for the gallery. Check **Update
Status**. Reloading the page does not confirm an Android package update.
To [schedule a WebAPK update](https://web.dev/articles/manifest-updates#test-manifest-updates),
finish active backups, plug in the phone and connect to Wi-Fi. Close the gallery
from Recents and force stop it in Android Settings → Apps. Tap **Update** in
`about://webapks`, check for **Pending**, open the gallery once, then close it
and force stop it again. After a few minutes check for **Successful**.
If the gallery is absent from the WebAPK list, open the site in
a regular Chrome tab. When Chrome offers installation, select **Install app**
on the welcome screen or in the library menu. You can also check Chrome’s
**⋮ → Install and create shortcut → Install** or **Add to Home screen → Install app**.
Keep the current installation and site data while troubleshooting missing shares.
A shortcut alone cannot receive shares. On iPhone use the in-app pickers.
Sharing starts backup automatically and can incur the usual upload charges.
With one saved library, sharing goes directly there. With several, tap the
destination once. Connect a first library or unlock it if prompted. After the
whole batch is checked, eligible missing files upload automatically. Check the
list for skipped files and any dates you need to enter. To review before
uploading, use either in-app picker instead.
Unassigned shares are held only in memory; dismissing or closing loses them.

A thumbnail or viewer preview is independent of the verified original. Read the
missing-slot reason: retry a timeout, use another browser for media opening or
drawing failures, check Settings → Shared thumbnails for settings errors, or
reconnect after publication failure. Retry previews repairs missing slots; after
reopening, select the same original bytes again. Open and compare the saved
original, including edits and paired Live/Motion files, and keep uncertain sources.

To disable OS sharing, remove share_target from the manifest while retaining the
worker POST handler and making it return its local recovery response before
parsing file parts. Stale registrations must receive in-app chooser instructions
without forwarding the POST. Rolling
back to a build without that handler can expose stale shares to the host; tell
users to avoid Share and use Choose files instead. No catalog migration is needed.
