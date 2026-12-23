# webrtc-channel Specification

## Purpose
Establish and maintain the direct WebRTC connection between paired browsers.

## Requirements

### Requirement: Direct connection only
The client SHALL configure only STUN ICE servers and SHALL NOT configure TURN or any relay.

#### Scenario: Peer connection created
- **WHEN** a pair session starts
- **THEN** every configured ICE server URL uses the `stun:` scheme

### Requirement: Two ordered channels
The initiator SHALL create ordered channels `p2p-control` (JSON) and `p2p-data` (binary `arraybuffer`) and send the SDP offer; the receiver SHALL bind incoming channels by label and answer.

#### Scenario: Initiator
- **WHEN** `pair_accepted` arrives with `initiator` true
- **THEN** both channels are created and an offer is sent

### Requirement: Early ICE candidates
Remote candidates received before the remote description is set SHALL be queued and applied once it is set.

#### Scenario: Candidate before description
- **WHEN** a candidate arrives before the offer or answer is applied
- **THEN** it is queued and added afterwards

### Requirement: Send backpressure
Sending SHALL pause while the data channel buffers more than 512 KB and resume when it drains to 64 KB. A closed channel SHALL fail the send instead of hanging.

#### Scenario: Channel closes while paused
- **WHEN** the channel closes during a backpressure wait
- **THEN** the pending send rejects with an error

### Requirement: Chunk size limit
Chunks SHALL NOT exceed the lower of 64 KiB and the SCTP maximum message size.

#### Scenario: Large SCTP limit
- **WHEN** the transport reports a maximum above 64 KiB
- **THEN** 64 KiB is used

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

### Requirement: Signaling failures reach the UI
A remote offer or answer that cannot be applied, or a local offer that cannot be created, SHALL leave the pair and show an error. A single ICE candidate that cannot be added SHALL only be logged.

#### Scenario: Invalid remote description
- **WHEN** `setRemoteDescription` rejects
- **THEN** the client sends `leave_pair` and shows an error
