# Show storage used by the open library

## Why

Gallery users can see their media but cannot tell how much space the originals and generated previews occupy. Measuring on demand lets owners see actual S3 usage while avoiding recurring work when nobody is looking.

## What Changes

- Show a library-wide total in the header, with original and thumbnail subtotals and measurement age available on demand. Fade black text toward light grey between minutes two and fifteen.
- Share the last successful measurement across clients. Only a visible, online gallery can initiate or continue a due measurement.
- Estimate intervening changes from synchronized media. Keep Trash included and distinguish estimates from measurements.
- Exclude other libraries, historical versions, incomplete uploads, billing estimates and unrelated bucket paths.

## Capabilities

### New Capabilities

- `gallery-storage-usage` covers measuring, caching, estimating and displaying current storage for one library.

### Modified Capabilities

None. Existing catalog synchronization and editing requirements remain unchanged.

## Impact

The gallery maintainer updates the PWA, owner API, stack policy, tests and operating guide. Owners deploy the API to enable the feature. Reuse the existing authenticated Lambda and library table with a dedicated summary row. Add prefix-restricted bucket listing permission. No new AWS resources, scheduled work, notifications, producer changes, configuration fields or changes to publisher trust.

Owners pay for paginated S3 lists, API and Lambda calls and small DynamoDB reads and conditional writes while in use. No media download is required. At 50,000 originals with two thumbnails each, full pages require 150 list requests per complete pass.
