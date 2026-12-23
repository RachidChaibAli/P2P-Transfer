# file-transfer Specification

## Purpose
Negotiate and stream files over the two data channels, and confirm that every byte arrived.

## Requirements

### Requirement: Offer and approval
The sender SHALL send `file_offer`, including its own alias as `senderName`, and SHALL NOT send file bytes until it receives `file_accept` for that `offerId`. The receiver MAY answer `file_reject`. File IDs SHALL be unique per offer.

#### Scenario: Offer accepted
- **WHEN** the receiver accepts
- **THEN** it replies `file_accept` with the agreed chunk size and the sender starts streaming

#### Scenario: Offer rejected
- **WHEN** the receiver rejects
- **THEN** the sender marks the pending uploads cancelled

### Requirement: Sequential batch
Files in one offer SHALL be transferred one at a time, in order, reading ahead one chunk while sending the current one.

#### Scenario: Two files
- **WHEN** the first file is acknowledged
- **THEN** the second file starts

### Requirement: Byte-verified completion
The sender SHALL drain its data buffer before sending `file_complete` with `totalBytes`. The receiver SHALL finalize only after receiving that many bytes and then reply `file_ack`. The receiver SHALL count a byte as received when it arrives, regardless of whether it has been written to storage yet; finalizing SHALL still wait until every received byte is stored. The sender SHALL mark the file completed only on `file_ack` with status `ok`.

#### Scenario: Control message overtakes data
- **WHEN** `file_complete` arrives before the last chunks
- **THEN** the receiver keeps the writer open until all bytes arrive

#### Scenario: Slow storage after all bytes arrived
- **WHEN** every byte has arrived but storage needs more than 15 seconds to write the queued data
- **THEN** the receiver does not report missing data, and replies `file_ack` with status `ok` once the data is stored

#### Scenario: Trailing data never arrives
- **WHEN** bytes are still missing 15 seconds after `file_complete`
- **THEN** the receiver aborts the writer and replies `file_ack` with status `error`

#### Scenario: No acknowledgment
- **WHEN** no `file_ack` arrives within 20 seconds
- **THEN** the sender marks the file failed and sends `transfer_cancel`

#### Scenario: Storage fails on completion
- **WHEN** the receiver's writer fails while finalizing a file
- **THEN** the receiver replies `file_ack` with status `error` and marks the file failed

#### Scenario: Buffer never drains
- **WHEN** the sender's data buffer does not drain within 15 seconds
- **THEN** the sender marks the file failed and sends `transfer_cancel` instead of `file_complete`

### Requirement: A failure ends the batch
When a file fails, both sides SHALL stop the offer and mark its remaining files cancelled. No file SHALL stay pending after its offer stopped.

#### Scenario: Write error on the receiver
- **WHEN** writing a received chunk fails
- **THEN** the receiver marks the file failed, sends `transfer_cancel` for the offer and the sender stops

#### Scenario: Send error mid-batch
- **WHEN** sending a chunk of the first file fails
- **THEN** that file is failed and the second file is cancelled

### Requirement: Cancellation
Either side SHALL be able to cancel an offer with `transfer_cancel` carrying its `offerId`; the receiver SHALL abort its writer. Cancelling a pending offer SHALL close the receiver's prompt.

#### Scenario: Sender cancels
- **WHEN** the sender cancels an active transfer
- **THEN** streaming stops and the receiver discards the partial file

### Requirement: Transfer history survives the end of a pair
When the pair ends for any reason, both sides SHALL stop every active transfer, discard partial received data, mark each active transfer failed and keep every finished transfer in the list until the user clears it.

#### Scenario: Peer disconnects mid-transfer
- **WHEN** the peer disconnects while a file is being received and an earlier file of the batch has completed
- **THEN** the partial file is discarded, the active and pending files show as failed and the completed file still shows as completed

#### Scenario: Sender loses the receiver
- **WHEN** the receiver's tab closes during an upload
- **THEN** the sender's upload shows as failed instead of disappearing
