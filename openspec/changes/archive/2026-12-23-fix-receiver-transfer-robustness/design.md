# Design

## Context

- `handleIncomingChunk` awaits `writer.writeChunk(chunk)` and only then adds the chunk's size to `receivedBytesCurrentFile`.
- Above 8 MB queued, `DirectDiskWriter.writeChunk` waits until the whole queue is flushed.
- The trailing-data timer, started by `file_complete`, fails the file when it fires and never re-checks the count.
- Both writers enqueue the chunk synchronously, before their first `await`, so `complete()` always sees every chunk that has arrived.
- `dropPair` in `useConnectionStore` calls `resetSessionTransfers(true)`, which wipes `transfers`. The `clearAll = false` branch already keeps the history, but marks active transfers `cancelled` and is never called.

## Goals / Non-Goals

**Goals:**
- Minimal changes to the existing modules, with no protocol change.

**Non-Goals:**
- Receiver-to-sender flow control, avoiding the `Blob` copy, and cleaning up files on disk. These go to the backlog.

## Decisions

1. **Count before the write, and re-check when the timer fires.**
   - Increment `receivedBytesCurrentFile` right after the arrival checks, before awaiting `writeChunk`.
   - When the trailing timer fires with all bytes counted, it does nothing: the finalize call made after the pending write completes finishes the file. `complete()` drains the queue, so finalizing still waits for the data to be stored.
   - The progress patch moves with the counter, so the UI shows what has arrived. It can reach 100 % while the disk is still writing.
   - Finalizing can now start while a `writeChunk` is still waiting for the disk queue to drain. `DirectDiskWriter.complete()` used to overwrite that waiter's resolver, which left the handler (and its chunk) pending forever. `complete()` now chains onto the existing resolver, as `writeChunk` does.
   - Alternative considered: run `checkAndFinalize` right after enqueueing, without awaiting the write. Rejected: a later failure of a pending write would also run the write-error path, and the two failure paths would need deduplicating.

2. **Keep the history on every pair end, and mark it `failed`.**
   - `dropPair` calls `resetSessionTransfers(false)`, and that branch marks active transfers `failed` with error `Connection lost`.
   - `failed` matches the existing rule "a failure ends the batch". `cancelled` is reserved for explicit user or peer cancellation.
   - A local `leavePair` also goes through `dropPair` and marks active transfers `failed`. This is acceptable: leaving mid-transfer is not a completed transfer.
   - `clearAll = true` stays for tests and for any future full reset.

3. **Warn from the modal, no new store state.**
   - The memory-bound files are all files without direct disk support, or `files.slice(1)` with it.
   - A constant `MEMORY_WARNING_BYTES = 1024 ** 3` sits next to the modal. The warning lists `name (size)` for each memory-bound file above it, using a new `incomingTransfer.memoryWarning` key with a `{files}` placeholder, in es and en.
   - The warning is shown below the storage note, which stays because the spec requires it (only the first file goes to disk). Accepting stays enabled.

## Risks / Trade-offs

- [A disk write fails after all bytes are counted] → `complete()` throws `hasError` and the existing storage-error path replies `file_ack` with status `error`.
- [A write failure leaves the `DirectDiskWriter` waiters unresolved] → This happens before and after this change: the flush loop resolves waiters only when the queue is empty. Fixing it is part of the backpressure backlog item.
- [Old history from a previous peer stays listed] → The user removes it with the existing "Clear finished" button.
- [The 1 GiB threshold is arbitrary] → It sits well below the observed 1.5-2 GB crash point and the roughly 2x peak at `Blob` creation.
