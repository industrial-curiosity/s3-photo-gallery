# Removal convergence

## ADDED Requirements

### Requirement: Removal convergence

The client SHALL remove obsolete media and cached bytes from the affected library on confirmed logical removal or snapshot reconciliation and prevent stale replies from restoring them.

#### Scenario: Open viewer on another device

- **WHEN** a device reconnects with a deleted photo open and an outstanding thumbnail request
- **THEN** the viewer advances or closes, cached copies and stale actions disappear and the late response cannot repopulate them

#### Scenario: Re-import or second library

- **WHEN** a delayed removal arrives after a newer import or another library has the same file ID
- **THEN** the newer import and the other library remain intact
