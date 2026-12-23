# Backlog

Pending work, not yet specified. Start each item with an OpenSpec change. See [AUDIT.md](AUDIT.md) for the full audit and what was fixed.

## Features and debt
- End-to-end integrity check per file (SHA-256 or CRC32).
- Stream every file of a batch to disk with `showDirectoryPicker`.
- Move the module-level transfer state in `useTransferStore.ts` into a session controller.
- Large files in memory mode can exhaust the tab (about 1.5-2 GB). Building the `Blob` on completion copies the chunks, so the peak is about twice the file size. The offer prompt warns above 1 GiB; avoiding the copy needs streaming (for example a Service Worker download).
- Pairing requests never time out on the server (the requester can cancel from the UI).
- Receiving has no real backpressure: `DirectDiskWriter` pauses `writeChunk`, but the data channel keeps delivering, so a slow disk grows memory. Needs receiver-to-sender flow control (for example a periodic ack every N MB that the sender waits for). Related: after a disk write error the flush loop never resolves the `writeChunk` calls waiting for the drain (the error still reaches the UI through `complete()` or the next write).
- An aborted disk transfer leaves the empty destination file created by the save dialog (and possibly a Chrome `.crswap` file if the tab dies mid-write).
- Losing the signaling WebSocket ends the pair, even when the direct WebRTC transfer is still healthy.
- The server assigns a new alias on every reconnection; a peer must re-enter it after a network drop.
- Rate-limit `request_pair` per connection (aliases can be guessed to spam prompts).

## Testing
- Missing store tests: read-ahead, multi-file batch success path.
- No tests for the signaling service or UI components.
- No real-browser test of the WebRTC lifecycle: add a Playwright test with two browser contexts (pair, transfer, download) and run it in CI against `docker compose`.

## Cleanup
- Backend tests warn that `httpx` with `starlette.testclient` is deprecated (install `httpx2`).
- The 250 kB bundle budget in `openspec/config.yaml` is exceeded if measured raw (285 kB raw, 87 kB gzip). Decide which measure applies.
