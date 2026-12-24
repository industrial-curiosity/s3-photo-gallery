## 1. Version policy and release identity

- [ ] 1.1 Define the shared contract policy, strict numeric version parsing, supported ranges, operation minima and computed full-functionality requirement. Keep the serving version independent from the website requirement, build stamp, route and catalog schema.
- [ ] 1.2 Add release checks for changed requirements against the previous published policy. Require a recorded breaking boundary, affected operations, first supporting version and successful API deployment evidence for an increase. Test compatible changes, candidate builds, failed deployments, numeric ordering, supported newer releases and unsupported majors.
- [ ] 1.3 Package the website policy with its immutable offline shell and expose release requirements in operator metadata. Verify that updating release.json, connecting to another owner or rolling back the website cannot change the running shell's policy.

## 2. Deployment warnings and backend reporting

- [ ] 2.1 Use the policy in API and website deployment commands and the direct CDK path. Warn before deployment actions, including standalone storage preparation. Test API-only, site-only, combined and rollback warnings with known and unknown peers, without probing private owners or adding approval prompts.
- [ ] 2.2 Emit X-Gallery-API-Version from the API response helper on success and application errors. Test library, upload, validation and service failure responses with existing authorization and catalog pinning.
- [ ] 2.3 Expose the header through the existing HTTP API CORS policy. Extend stack assertions to preserve origin and method restrictions, storage CORS, permissions, API-only isolation and unchanged resource ownership.

## 3. Client checks and recovery

- [ ] 3.1 Inspect the header in the shared request client, transfer successful connection evidence into the pinned session and revalidate on reconnect or explicit check. Cover missing, malformed, duplicate and unsupported versions, auth failures, offline transitions, identity changes, stale replies and library switches.
- [ ] 3.2 Apply capability and version requirements to controls and outgoing operations. Check before dependent uploads, retries, date repair and preview publication. Keep compatible features, job inspection and cancellation available. Test that disabled uploads stay disabled without a misleading warning.
- [ ] 3.3 Show persistent, accessible warnings in the library and affected dialogs. Include required and observed versions or unverified status, the responsible component and Check again. Respect the existing safe update flow for incompatible newer APIs.
- [ ] 3.4 Pause pending work on mismatch, preserve progress and reconcile uncertain writes before resuming. Verify that a late reply cannot dismiss a warning, trigger duplicate publication or authorize cleanup.
- [ ] 3.5 Exercise old and new API and website combinations in cross-origin browser fixtures at desktop and mobile widths. Include the original generic 400 regression, a hidden header, compatible unequal versions, queued work, rollback mid-transfer and recovery after upgrade.

## 4. Documentation and verification

- [ ] 4.1 Document the version policy, breaking-change examples, operator warning text, release order, header diagnostics, old installed clients and rollback in the gallery design and operator guide. Extend local verification with the mixed-version matrix.
- [ ] 4.2 Run npm run build, npm run test, npm run test:stacks and npm run test:browser. Verify an isolated API release does not advance the website requirement.
- [ ] 4.3 Run npx cdk synth and an authorized read-only npx cdk diff for the selected configuration. Check header exposure, code assets and absence of new services, storage or permission expansion.

## 5. Release and acceptance

- [ ] 5.1 Obtain explicit owner approval before any deployment or live migration. Deploy the supporting API first and record the successful contract version and cross-origin browser check without storing private connection details.
- [ ] 5.2 Promote the verified timestamp dependency for the matching website release. Check the embedded minimum and warnings before separately authorized website publication. Verify the first upload, unaffected browsing on an older endpoint and recovery after upgrade using disposable media.
