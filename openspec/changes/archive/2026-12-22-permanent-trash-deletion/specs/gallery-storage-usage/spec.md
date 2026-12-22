# Permanent deletion estimates

## ADDED Requirements

### Requirement: Permanent deletion estimates

The gallery SHALL label estimated current bytes before confirmation, disclose missing sizes and historical version exclusions and reconcile verified cleanup with the shared measurement.

#### Scenario: Older versions present

- **WHEN** a 10 MB original has 20 MB of older versions and unknown preview sizes
- **THEN** the confirmation identifies 10 MB as known current content and explains both exclusions

#### Scenario: Partial cleanup and replay

- **WHEN** cleanup fails, later succeeds and its success receipt is replayed
- **THEN** the gallery reports no premature savings and reconciles current storage once without subtracting retained history from current totals
