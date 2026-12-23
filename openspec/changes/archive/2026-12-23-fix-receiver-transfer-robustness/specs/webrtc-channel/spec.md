# Spec Delta

## MODIFIED Requirements

### Requirement: Connection loss recovery
The client SHALL wait 6 seconds for a `disconnected` connection to recover before leaving the pair, and SHALL leave immediately on `failed`.

#### Scenario: Recovery within grace period
- **WHEN** the connection returns to `connected` within 6 seconds
- **THEN** the session continues

#### Scenario: Terminal failure
- **WHEN** the connection state becomes `failed`
- **THEN** the client leaves the pair, marks active transfers failed while keeping finished ones, and shows an error

#### Scenario: No direct route
- **WHEN** the connection reaches `failed` without ever having been `connected`
- **THEN** the error says that no direct connection is possible between the two networks
