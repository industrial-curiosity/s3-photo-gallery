# Website release retention

## ADDED Requirements

### Requirement: Two published website releases

Each website deployment SHALL package only the incoming release, publish its immutable assets before changing the entry files and retain the current and immediately preceding published versions in the website bucket. Cleanup SHALL use release identity independently of object age, S3 Versioning and upload order. It SHALL leave unrelated keys, stable entry files, private media, catalogs and API-only deployments untouched.

#### Scenario: First publication and repeat deployment

- **WHEN** a new website publishes its first release or deploys the same release again
- **THEN** it needs no previous tag and a repeat preserves the existing release pair

#### Scenario: Three releases and an abandoned upload

- **WHEN** A and B were published, X uploaded only assets, and C publishes after B
- **THEN** the site retains C and B including their versioned workers, removes A and X even across multiple listing pages and serves C at the stable entry

#### Scenario: Incomplete publication or stale cleanup

- **WHEN** publication fails before the entry deployment completes or the active manifest no longer identifies the cleanup target
- **THEN** cleanup removes no files for that request and the previous published release remains available

#### Scenario: Retry after a partial delete

- **WHEN** S3 reports an error for one key in a removal batch
- **THEN** the deployment reports the error and a retry can remove remaining obsolete keys without touching either protected release

#### Scenario: Removing a stack

- **WHEN** CloudFormation deletes the retention resources
- **THEN** their handlers delete no objects
