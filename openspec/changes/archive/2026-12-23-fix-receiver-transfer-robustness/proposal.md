# Proposal

## Why

A review of the receiver's memory and failure paths found three problems with simple fixes:

- With a slow disk, a fully received file can be reported as failed.
- After a connection loss, the user loses every record of the transfer.
- The offer prompt does not warn when a file large enough to crash the tab will be held in memory.

## What Changes

- **Received bytes are counted on arrival.** The receiver counts each chunk when it arrives, not when its disk write finishes. While the direct disk writer drains its queue, every write waits. Counting on completion delays the count, so the 15 s trailing-data timeout can fire on a file whose bytes have all arrived. Finalizing still waits for the queue to reach the disk, because `complete()` drains it first.
- **Transfer history survives the end of a pair.** When the pair ends for any reason (peer disconnected, WebRTC `failed`, grace period expired, signaling socket lost, local leave), active transfers are marked `failed` and finished ones stay in the list. Today the list is wiped, so the user sees only a generic connection error.
- **The offer prompt warns about large in-memory files.** When a file that will be buffered in memory is larger than 1 GiB, the prompt shows a warning with that file's name and size. Today the prompt shows only a generic note. The warning does not block acceptance.

Deferred to `docs/BACKLOG.md`, because these need design work:

- Receiver-to-sender flow control: real backpressure for slow disks.
- The roughly 2x peak memory when the memory writer builds its `Blob`.
- The empty destination file, and possible `.crswap`, left on disk after an aborted disk transfer.
- A signaling socket drop that ends a healthy P2P transfer.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `file-transfer`: byte-verified completion counts bytes on arrival. A new requirement keeps transfer history when the pair ends.
- `webrtc-channel`: the terminal-failure scenario keeps transfers as failed instead of resetting them.
- `ui-shell`: the file-offer prompt warns about in-memory files above 1 GiB.

## Impact

- `frontend/src/stores/useTransferStore.ts`: the receive counter, and `resetSessionTransfers`.
- `frontend/src/stores/useConnectionStore.ts`: `dropPair` keeps the history.
- `frontend/src/components/transfer/IncomingTransferModal.tsx` and `frontend/src/i18n/translations.ts`: the warning.
- Tests: `frontend/tests/transfer.store.spec.ts` and `frontend/tests/connection.store.spec.ts`.
- `docs/BACKLOG.md` and `docs/AUDIT.md`: the deferred items.
- No protocol, backend or dependency changes.
