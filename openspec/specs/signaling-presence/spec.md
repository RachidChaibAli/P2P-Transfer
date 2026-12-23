# signaling-presence Specification

## Purpose
Register browser clients over WebSocket, give each an identity, and protect the signaling server from bad input.

## Requirements

### Requirement: Session identity
The server SHALL assign each WebSocket connection on `/ws` a unique `sessionId` and a display name of the form `Adjective Noun#NNNN`, and SHALL send them in a `welcome` message.

#### Scenario: Client connects
- **WHEN** a client opens a WebSocket to `/ws`
- **THEN** it receives `welcome` with `sessionId` and `displayName`

### Requirement: Message validation
The server SHALL reject oversized (more than 64 KB), non-JSON or schema-invalid messages with error code `INVALID_MESSAGE` and SHALL keep the connection open.

#### Scenario: Oversized payload
- **WHEN** a client sends a message larger than 65536 bytes
- **THEN** the server replies `INVALID_MESSAGE` and does not process it

#### Scenario: Unknown message type
- **WHEN** a client sends JSON with a missing or unknown `type`
- **THEN** the server replies `INVALID_MESSAGE`

### Requirement: Automatic reconnection
The client SHALL reconnect after an unexpected socket close with exponential backoff from 1 s up to 30 s, and SHALL reset its pairing and transfer state while disconnected.

#### Scenario: Server connection drops
- **WHEN** the WebSocket closes without an explicit disconnect
- **THEN** the client clears the session and schedules a reconnection

### Requirement: No silent drops while offline
The client SHALL NOT queue signaling messages. When a user action cannot be sent because the socket is not open, the client SHALL keep its previous state and show an error.

#### Scenario: Pair request while reconnecting
- **WHEN** the user requests a pair while the socket is closed
- **THEN** the client stays `idle` and shows that the server is unreachable
