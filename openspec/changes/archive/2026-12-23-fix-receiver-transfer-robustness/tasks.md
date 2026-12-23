# Tasks

## 1. Count received bytes on arrival

- [x] 1.1 In `frontend/src/stores/useTransferStore.ts`, increment `receivedBytesCurrentFile` (and patch progress) before awaiting `writer.writeChunk`. Make the trailing-data timer do nothing when all expected bytes are already counted. Make `DirectDiskWriter.complete()` chain onto a pending `writeChunk` resolver (see design.md). Verify that `npx tsc -b` passes.
- [x] 1.2 Add tests to `frontend/tests/transfer.store.spec.ts`:
  - A writer whose `writeChunk` stays pending longer than `TRAILING_DATA_TIMEOUT_MS` (fake timers) still gets `file_ack` with status `ok` once the write resolves, and never sends status `error`.
  - The existing "trailing data never arrives" test still fails the file.

  Verify with `npx vitest run tests/transfer.store.spec.ts`.

## 2. Keep transfer history when the pair ends

- [x] 2.1 In `useTransferStore.ts`, make `resetSessionTransfers(false)` mark active transfers `failed` with error `Connection lost`. In `frontend/src/stores/useConnectionStore.ts`, make `dropPair` call `resetSessionTransfers(false)`. Verify that `npx tsc -b` passes.
- [x] 2.2 Add tests:
  - `transfer.store.spec.ts`: with one completed file and one active download, `resetSessionTransfers(false)` keeps the completed file, marks the active file failed, discards the receiver writer (abort called) and clears `pendingOffer`.
  - `connection.store.spec.ts`: on `peer_disconnected` and on WebRTC `failed`, an active transfer is left `failed` instead of removed.

  Verify with `npx vitest run`.

## 3. Warn about large in-memory files in the offer prompt

- [x] 3.1 Add `incomingTransfer.memoryWarning` (with `{files}`) to the type and to both languages in `frontend/src/i18n/translations.ts`. In `frontend/src/components/transfer/IncomingTransferModal.tsx`, compute the memory-bound files above `MEMORY_WARNING_BYTES` (1 GiB): all files without disk support, files after the first with disk support. When there are any, show the warning in place of the storage note, with no inline styles and conditional JSX as `cond ? <X/> : null`. Verify that `npx tsc -b` passes, and check manually in a browser that a 1.1 GiB second file in a batch shows the warning and a 1.1 GiB first file with disk support does not.

## 4. Deferred items and docs

- [x] 4.1 In `docs/BACKLOG.md`:
  - Extend the memory item with the roughly 2x peak when the `Blob` is built.
  - Add: the empty destination file (and possible `.crswap`) left on disk after an aborted disk transfer.
  - Add: a signaling socket drop ends a healthy P2P transfer.
  - Add: `DirectDiskWriter` waiters are never resolved after a flush error, as part of the backpressure item.

  In `docs/AUDIT.md`, add rows for the slow-disk false failure (fixed), the history wiped on connection loss (fixed) and the missing large-file warning (fixed). Verify that the files render and that the items match `proposal.md`.

## 5. Integration checks

- [x] 5.1 Run the full frontend checks: `npx tsc -b`, `npx vitest run` and the no-TURN grep (`grep -rniE "turns?:[a-z0-9]" frontend/src backend/src` prints nothing). Then run `docker compose build` and confirm the bundle is still within budget.

## Workflow follow-up

- Archive the change after review (`openspec archive fix-receiver-transfer-robustness`).
