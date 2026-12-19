# Local gallery verification

The [AWS rehearsal](gallery-rehearsal.md) was a one-off. All routine tests use synthetic records, mock services or local CDK synthesis without AWS lookups.

- Run `npm run build`, `npm test` and `npm run test:stacks` to check compilation, bundled handlers, catalog fixtures, stale GSI hits, conflict and receipt replay, and all three infrastructure layouts.
- Run `npm run test:browser` after installing Playwright Chromium. This uses separate browser contexts at 1280 and 390 pixels, a loopback site and a mocked owner API. It covers offline cache use, update timing, multiple tabs, editor prompts, date and label changes, numbered albums, duplicate groups, fullscreen navigation and cross-page selection.
- Run `npm run test:browser -- --measure` to add 20 cold and warm preview trials. Mock requests introduce a 150 ms delay and the preview uses a small synthetic image. With Chromium, first preview p95 was 708 ms and cached redisplay p95 was 44 ms. The design targets are 3 seconds and 200 ms. These are component measurements with a single preview, not a 50,000-item AWS browser benchmark.
- Run `npm run benchmark` for the separate 50,000-item local worker workload. One run indexed in 92 ms and filtered and sorted at p95 of 78 ms across 20 iterations. That fixture serialized to 16,453,061 bytes. At 5 Mbps uncompressed payload transfer alone would take about 27 seconds, excluding latency. Real metadata, network time, index convergence, concurrent writer throughput, browser storage and device performance vary.

Public hosting requires separate owner DNS, certificate, bucket and API configuration. No production endpoint, conversion or rollout is implied by these results.
