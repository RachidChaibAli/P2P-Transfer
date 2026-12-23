# peer-pairing Specification

## Purpose
Let two connected clients agree to form an exclusive pair and relay signaling between them.

## Requirements

### Requirement: Pairing request
The server SHALL accept `request_pair` only from an `idle` client, targeting another `idle` client by session ID or case-insensitive display name. The requester becomes `outgoing_request` and the target `incoming_request`.

#### Scenario: Valid request
- **WHEN** an idle client requests an idle target
- **THEN** the target receives `incoming_request` with the requester's ID and name

#### Scenario: Requester is busy
- **WHEN** a non-idle client sends `request_pair`
- **THEN** the server replies `INVALID_STATE`

#### Scenario: Target unavailable
- **WHEN** the target is offline, busy or the requester itself
- **THEN** the server replies `PEER_UNAVAILABLE`

### Requirement: Explicit consent
A pair SHALL form only when the target sends `accept_pair` for the pending requester. Both receive `pair_accepted`, with `initiator` true for the requester and false for the target.

#### Scenario: Accept
- **WHEN** the target accepts the pending request
- **THEN** both clients become `paired`

#### Scenario: Reject
- **WHEN** the target sends `reject_pair`
- **THEN** the requester receives `pair_rejected` and both become `idle`

#### Scenario: Accept without a matching request
- **WHEN** a client accepts a request that is not pending
- **THEN** the server replies `INVALID_STATE`

### Requirement: Leave and disconnect
On `leave_pair` or socket loss the server SHALL return the other party to `idle` and notify it: `peer_disconnected` if paired, `pair_rejected` if the request was still pending.

#### Scenario: Paired peer drops
- **WHEN** a paired client disconnects
- **THEN** its partner receives `peer_disconnected`

#### Scenario: Requester cancels while pending
- **WHEN** a client with a pending request leaves or disconnects
- **THEN** the other party receives `pair_rejected`

### Requirement: Signaling relay
The server SHALL forward `offer`, `answer` and `ice-candidate` signals only between paired clients.

#### Scenario: Signal without a pair
- **WHEN** an unpaired client sends `signal`
- **THEN** the server replies `NOT_PAIRED`
