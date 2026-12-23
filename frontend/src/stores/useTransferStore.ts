import { create } from 'zustand';
import type {
  ControlMessage,
  FileMetadata,
  TransferOfferPayload,
  TransferProgress,
  TransferStatus,
} from '../types/transfer.types';
import { webrtcService } from '../services/webrtc.service';
import { DirectDiskWriter, MemoryWriter, type IStorageWriter } from '../services/storageWriter';
import { generateUUID } from '../utils/uuid';
import { isDebugLoggingEnabled, logger } from '../utils/logger';

/** Receiver: how long to wait for trailing bytes after `file_complete`. */
export const TRAILING_DATA_TIMEOUT_MS = 15000;
/** Sender: how long to wait for the data channel buffer to drain before `file_complete`. */
export const BUFFER_DRAIN_TIMEOUT_MS = 15000;
/** Sender: how long to wait for `file_ack` after `file_complete`. */
export const ACK_TIMEOUT_MS = 20000;
const UI_UPDATE_INTERVAL_MS = 250;

/** Reads a Blob slice into an ArrayBuffer, in browsers and in the test environment. */
async function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return await blob.arrayBuffer();
  }
  return await new Response(blob).arrayBuffer();
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

const ACTIVE_STATUSES: readonly TransferStatus[] = ['pending_approval', 'transferring'];

interface TransferStore {
  pendingOffer: TransferOfferPayload | null;
  transfers: Record<string, TransferProgress>;
  isSending: boolean;

  // Actions
  initTransferEvents: () => () => void;
  sendOffer: (files: File[], senderName?: string) => Promise<void>;
  /** Throws if the storage writer cannot be created; the offer stays pending. */
  acceptOffer: (offerId: string, customFileHandle?: FileSystemFileHandle | null) => Promise<void>;
  rejectOffer: (offerId: string, reason?: string) => void;
  cancelTransfer: (fileId: string) => void;
  clearFinished: () => void;
  resetSessionTransfers: (clearAll?: boolean) => void;
}

type SetState = (fn: (state: TransferStore) => Partial<TransferStore>) => void;

// --- Sender state -----------------------------------------------------------

interface OutgoingOffer {
  offerId: string;
  files: File[];
  metadata: FileMetadata[];
}

/** The offer this side is sending. Set to null to stop the send loop. */
let outgoingOffer: OutgoingOffer | null = null;

// --- Receiver state ---------------------------------------------------------

interface IncomingOffer {
  offerId: string;
  files: FileMetadata[];
  index: number;
}

let incomingOffer: IncomingOffer | null = null;
let activeWriter: IStorageWriter | null = null;
let receivedBytesCurrentFile = 0;
let pendingComplete: { fileId: string; totalBytes: number } | null = null;
let trailingTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
let receiverStartTime = 0;
let lastUiUpdateTime = 0;
let lastDiagLogTime = 0;

function currentReceivingFile(): FileMetadata | null {
  if (!incomingOffer) return null;
  return incomingOffer.files[incomingOffer.index] ?? null;
}

function clearTrailingTimer(): void {
  if (trailingTimeoutTimer) {
    clearTimeout(trailingTimeoutTimer);
    trailingTimeoutTimer = null;
  }
}

/** Stops receiving: aborts the writer and forgets the incoming offer. */
async function resetReceiver(abortReason: string): Promise<void> {
  clearTrailingTimer();
  pendingComplete = null;
  receivedBytesCurrentFile = 0;
  incomingOffer = null;
  const writer = activeWriter;
  activeWriter = null;
  if (writer) {
    try {
      await writer.abort(abortReason);
    } catch (err) {
      logger.warn('[Transfer] Failed to abort storage writer:', err);
    }
  }
}

function startReceivingFile(file: FileMetadata, writer: IStorageWriter): void {
  activeWriter = writer;
  receivedBytesCurrentFile = 0;
  pendingComplete = null;
  receiverStartTime = performance.now();
  lastUiUpdateTime = receiverStartTime;
  logger.debug(`[Transfer] Receiving "${file.name}" (${file.size} bytes)`);
}

// --- State helpers ----------------------------------------------------------

function patchTransfer(set: SetState, fileId: string, patch: Partial<TransferProgress>): void {
  set((state) => {
    const current = state.transfers[fileId];
    if (!current) return {};
    return { transfers: { ...state.transfers, [fileId]: { ...current, ...patch } } };
  });
}

/** Applies `patch` to every still-active transfer of an offer. */
function patchActiveOfferTransfers(set: SetState, offerId: string, patch: Partial<TransferProgress>): void {
  set((state) => {
    const updated = { ...state.transfers };
    let changed = false;
    for (const [id, transfer] of Object.entries(updated)) {
      if (transfer.offerId === offerId && ACTIVE_STATUSES.includes(transfer.status)) {
        updated[id] = { ...transfer, ...patch };
        changed = true;
      }
    }
    return changed ? { transfers: updated } : {};
  });
}

/** Marks one file failed and the rest of its offer cancelled: a failure ends the batch. */
function failFileAndBatch(set: SetState, offerId: string, fileId: string, error: string): void {
  patchTransfer(set, fileId, { status: 'failed', error, speedBytesPerSec: 0, etaSeconds: 0 });
  patchActiveOfferTransfers(set, offerId, { status: 'cancelled', error });
}

function progressPatch(transferred: number, total: number, startTime: number, now: number): Partial<TransferProgress> {
  const elapsedSec = Math.max(0.1, (now - startTime) / 1000);
  const avgSpeed = transferred / elapsedSec;
  const remaining = Math.max(0, total - transferred);
  return {
    transferredBytes: transferred,
    percent: total > 0 ? Math.min(100, Math.round((transferred / total) * 100)) : 100,
    speedBytesPerSec: avgSpeed,
    etaSeconds: avgSpeed > 0 ? Math.ceil(remaining / avgSpeed) : 0,
  };
}

// --- Receiver flow ----------------------------------------------------------

/**
 * Finalizes the current file once `file_complete` arrived and all its bytes were
 * received; otherwise starts the trailing-data timeout.
 */
async function checkAndFinalizeReceiverFile(set: SetState): Promise<void> {
  const file = currentReceivingFile();
  const offer = incomingOffer;
  if (!file || !offer || !pendingComplete || pendingComplete.fileId !== file.id) return;

  const expectedBytes = pendingComplete.totalBytes;

  if (receivedBytesCurrentFile < expectedBytes) {
    if (!trailingTimeoutTimer) {
      trailingTimeoutTimer = setTimeout(() => {
        trailingTimeoutTimer = null;
        // Every byte arrived: a write is still pending and finalizes the file when it completes.
        if (receivedBytesCurrentFile >= expectedBytes) return;
        const error = `Incomplete transfer: received ${receivedBytesCurrentFile} of ${expectedBytes} bytes`;
        logger.error(`[Transfer] ${error} for "${file.name}"`);
        webrtcService.sendControl({ type: 'file_ack', fileId: file.id, status: 'error', error });
        failFileAndBatch(set, offer.offerId, file.id, error);
        void resetReceiver('Timeout waiting for trailing data');
      }, TRAILING_DATA_TIMEOUT_MS);
    }
    return;
  }

  clearTrailingTimer();
  pendingComplete = null;

  const writer = activeWriter;
  activeWriter = null;
  try {
    if (writer) await writer.complete();
  } catch (err) {
    const error = `Failed to save file: ${errorMessage(err, 'storage error')}`;
    logger.error(`[Transfer] ${error} ("${file.name}")`);
    webrtcService.sendControl({ type: 'file_ack', fileId: file.id, status: 'error', error });
    failFileAndBatch(set, offer.offerId, file.id, error);
    await resetReceiver('Storage error');
    return;
  }

  webrtcService.sendControl({
    type: 'file_ack',
    fileId: file.id,
    status: 'ok',
    bytesReceived: receivedBytesCurrentFile,
  });
  patchTransfer(set, file.id, {
    status: 'completed',
    transferredBytes: expectedBytes,
    percent: 100,
    speedBytesPerSec: 0,
    etaSeconds: 0,
  });

  // Next file of the batch: only the first file can stream to disk (storage-writer spec).
  offer.index++;
  const next = currentReceivingFile();
  if (next) {
    startReceivingFile(next, new MemoryWriter(next));
  } else {
    incomingOffer = null;
    receivedBytesCurrentFile = 0;
  }
}

async function handleIncomingChunk(set: SetState, chunk: ArrayBuffer): Promise<void> {
  const file = currentReceivingFile();
  const offer = incomingOffer;
  const writer = activeWriter;
  if (!file || !offer || !writer) return;

  // Count on arrival, not after the write: a slow disk must not delay the count
  // past the trailing-data timeout. complete() still waits for the queued data.
  const isFirstChunk = receivedBytesCurrentFile === 0;
  receivedBytesCurrentFile += chunk.byteLength;

  const now = performance.now();
  if (isFirstChunk || now - lastUiUpdateTime >= UI_UPDATE_INTERVAL_MS || receivedBytesCurrentFile >= file.size) {
    lastUiUpdateTime = now;
    patchTransfer(set, file.id, {
      status: 'transferring',
      ...progressPatch(receivedBytesCurrentFile, file.size, receiverStartTime, now),
    });
  }

  if (isDebugLoggingEnabled && now - lastDiagLogTime >= 1000) {
    lastDiagLogTime = now;
    const received = receivedBytesCurrentFile;
    void webrtcService.getConnectionDiagnostics().then((diag) => {
      logger.debug(
        `[Transfer] ${received}/${file.size} bytes, RTT ${diag?.icePair?.currentRoundTripTime ?? 'n/a'}s, ` +
          `lost ${diag?.icePair?.packetsLost ?? 0}, ${diag?.icePair?.local ?? '?'} <-> ${diag?.icePair?.remote ?? '?'}`
      );
    });
  }

  try {
    await writer.writeChunk(chunk);
  } catch (err) {
    const error = `Failed to write data: ${errorMessage(err, 'storage error')}`;
    logger.error(`[Transfer] ${error} ("${file.name}")`);
    // Tell the sender to stop; it has no other way to learn about the failure.
    webrtcService.sendControl({ type: 'transfer_cancel', offerId: offer.offerId, reason: error });
    failFileAndBatch(set, offer.offerId, file.id, error);
    await resetReceiver('Storage error');
    return;
  }

  // The offer may have been cancelled while the write was pending.
  if (incomingOffer !== offer || currentReceivingFile() !== file) return;

  await checkAndFinalizeReceiverFile(set);
}

// --- Sender flow ------------------------------------------------------------

function waitForAck(fileId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      unsubscribe();
      resolve({ ok: false, error: 'Timeout waiting for receiver acknowledgment' });
    }, ACK_TIMEOUT_MS);

    const unsubscribe = webrtcService.onControlMessage((msg) => {
      if (msg.type === 'file_ack' && msg.fileId === fileId) {
        clearTimeout(timer);
        unsubscribe();
        resolve(msg.status === 'ok' ? { ok: true } : { ok: false, error: msg.error || 'Receiver reported a failure' });
      } else if (msg.type === 'transfer_cancel') {
        clearTimeout(timer);
        unsubscribe();
        resolve({ ok: false, error: msg.reason || 'Cancelled by peer' });
      }
    });
  });
}

/** Sends one file. Returns false when the batch must stop. */
async function sendFile(set: SetState, offer: OutgoingOffer, file: File, meta: FileMetadata, chunkSize: number): Promise<boolean> {
  const isActive = () => outgoingOffer === offer;
  patchTransfer(set, meta.id, { status: 'transferring' });

  let transferred = 0;
  const startTime = performance.now();
  let lastUiUpdate = startTime;

  // Read one chunk ahead so disk reads overlap with sending.
  let nextRead: Promise<ArrayBuffer> | null = file.size > 0 ? readBlobAsArrayBuffer(file.slice(0, chunkSize)) : null;

  while (nextRead) {
    const buffer = await nextRead;
    if (!isActive()) return false;

    const nextStart = transferred + buffer.byteLength;
    nextRead = nextStart < file.size ? readBlobAsArrayBuffer(file.slice(nextStart, nextStart + chunkSize)) : null;

    try {
      await webrtcService.sendChunk(buffer);
    } catch (err) {
      if (!isActive()) return false;
      failFileAndBatch(set, offer.offerId, meta.id, errorMessage(err, 'Send error'));
      return false;
    }
    transferred = nextStart;

    const now = performance.now();
    if (now - lastUiUpdate >= UI_UPDATE_INTERVAL_MS || transferred >= file.size) {
      lastUiUpdate = now;
      patchTransfer(set, meta.id, progressPatch(transferred, file.size, startTime, now));
    }
  }

  try {
    await webrtcService.waitForBufferedAmountZero(BUFFER_DRAIN_TIMEOUT_MS);
  } catch (err) {
    if (!isActive()) return false;
    const error = errorMessage(err, 'Data channel did not drain');
    webrtcService.sendControl({ type: 'transfer_cancel', offerId: offer.offerId, reason: error });
    failFileAndBatch(set, offer.offerId, meta.id, error);
    return false;
  }
  if (!isActive()) return false;

  const ack = waitForAck(meta.id);
  webrtcService.sendControl({ type: 'file_complete', fileId: meta.id, totalBytes: file.size });
  const result = await ack;
  if (!isActive()) return false;

  if (!result.ok) {
    // On timeout the receiver may still be waiting: tell it to stop.
    webrtcService.sendControl({ type: 'transfer_cancel', offerId: offer.offerId, reason: result.error });
    failFileAndBatch(set, offer.offerId, meta.id, result.error);
    return false;
  }

  patchTransfer(set, meta.id, {
    status: 'completed',
    transferredBytes: file.size,
    percent: 100,
    speedBytesPerSec: 0,
    etaSeconds: 0,
  });
  return true;
}

async function startSendingFiles(set: SetState, offer: OutgoingOffer, agreedChunkSize?: number): Promise<void> {
  const chunkSize = Math.min(agreedChunkSize || webrtcService.getMaxChunkSize(), webrtcService.getMaxChunkSize());
  try {
    for (let i = 0; i < offer.files.length; i++) {
      const ok = await sendFile(set, offer, offer.files[i], offer.metadata[i], chunkSize);
      if (!ok) return;
    }
  } finally {
    if (outgoingOffer === offer) {
      outgoingOffer = null;
      set(() => ({ isSending: false }));
    }
  }
}

// --- Store ------------------------------------------------------------------

export const useTransferStore = create<TransferStore>((set, get) => {
  /** Local side of a cancellation, whichever side started it. */
  const cancelOfferLocally = async (offerId: string, reason: string) => {
    if (get().pendingOffer?.offerId === offerId) {
      set({ pendingOffer: null });
    }
    if (outgoingOffer?.offerId === offerId) {
      outgoingOffer = null;
      set({ isSending: false });
    }
    if (incomingOffer?.offerId === offerId) {
      await resetReceiver(reason);
    }
    patchActiveOfferTransfers(set, offerId, { status: 'cancelled', error: reason, speedBytesPerSec: 0, etaSeconds: 0 });
  };

  const handleControlMessage = async (msg: ControlMessage) => {
    switch (msg.type) {
      case 'file_offer':
        logger.debug('[Transfer] Offer received:', msg.offer.offerId, msg.offer.files.length, 'files');
        set({ pendingOffer: msg.offer });
        break;

      case 'file_accept':
        if (outgoingOffer?.offerId === msg.offerId) {
          void startSendingFiles(set, outgoingOffer, msg.agreedChunkSize);
        }
        break;

      case 'file_reject':
        if (outgoingOffer?.offerId === msg.offerId) {
          outgoingOffer = null;
          set({ isSending: false });
        }
        patchActiveOfferTransfers(set, msg.offerId, { status: 'cancelled', error: msg.reason || 'Rejected by peer' });
        break;

      case 'file_complete': {
        const file = currentReceivingFile();
        if (!file || file.id !== msg.fileId) return;
        pendingComplete = { fileId: msg.fileId, totalBytes: msg.totalBytes ?? file.size };
        await checkAndFinalizeReceiverFile(set);
        break;
      }

      case 'file_ack':
        // Handled by the sender's per-file waitForAck.
        break;

      case 'transfer_cancel':
        logger.info('[Transfer] Peer cancelled offer', msg.offerId, msg.reason);
        await cancelOfferLocally(msg.offerId, msg.reason || 'Cancelled by peer');
        break;
    }
  };

  return {
    pendingOffer: null,
    transfers: {},
    isSending: false,

    initTransferEvents: () => {
      // Listeners return their promise so callers (and tests) can await processing.
      const unsubControl = webrtcService.onControlMessage((msg) => handleControlMessage(msg));
      const unsubBinary = webrtcService.onBinaryChunk((chunk) => handleIncomingChunk(set, chunk));
      return () => {
        unsubControl();
        unsubBinary();
      };
    },

    sendOffer: async (files: File[], senderName = '') => {
      if (files.length === 0 || outgoingOffer) return;

      const offerId = generateUUID();
      const chunkSize = webrtcService.getMaxChunkSize();
      const metadata: FileMetadata[] = files.map((file, idx) => ({
        id: `${offerId}:${idx}`,
        name: file.name,
        size: file.size,
        type: file.type || 'application/octet-stream',
        lastModified: file.lastModified,
        totalChunks: Math.ceil(file.size / chunkSize),
        chunkSize,
      }));

      const initialTransfers: Record<string, TransferProgress> = {};
      for (const m of metadata) {
        initialTransfers[m.id] = {
          fileId: m.id,
          offerId,
          name: m.name,
          totalBytes: m.size,
          transferredBytes: 0,
          percent: 0,
          speedBytesPerSec: 0,
          etaSeconds: 0,
          status: 'pending_approval',
          direction: 'upload',
        };
      }

      const sent = webrtcService.sendControl({
        type: 'file_offer',
        offer: {
          offerId,
          senderName,
          files: metadata,
          totalBytes: files.reduce((acc, f) => acc + f.size, 0),
          supportedMaxChunkSize: chunkSize,
        },
      });

      if (!sent) {
        for (const id of Object.keys(initialTransfers)) {
          initialTransfers[id] = { ...initialTransfers[id], status: 'failed', error: 'Connection is not ready' };
        }
        set((state) => ({ transfers: { ...state.transfers, ...initialTransfers } }));
        return;
      }

      outgoingOffer = { offerId, files, metadata };
      set((state) => ({ isSending: true, transfers: { ...state.transfers, ...initialTransfers } }));
    },

    acceptOffer: async (offerId: string, customFileHandle?: FileSystemFileHandle | null) => {
      const { pendingOffer } = get();
      if (!pendingOffer || pendingOffer.offerId !== offerId) return;

      const firstFile = pendingOffer.files[0];
      // Create the writer first: if it fails the offer stays pending and the caller shows the error.
      const writer: IStorageWriter | null = firstFile
        ? customFileHandle
          ? await DirectDiskWriter.createFromHandle(customFileHandle)
          : new MemoryWriter(firstFile)
        : null;

      await resetReceiver('Replaced by a new offer');
      incomingOffer = { offerId, files: pendingOffer.files, index: 0 };
      if (firstFile && writer) {
        startReceivingFile(firstFile, writer);
      }

      const initialTransfers: Record<string, TransferProgress> = {};
      for (const m of pendingOffer.files) {
        initialTransfers[m.id] = {
          fileId: m.id,
          offerId,
          name: m.name,
          totalBytes: m.size,
          transferredBytes: 0,
          percent: 0,
          speedBytesPerSec: 0,
          etaSeconds: 0,
          status: 'pending_approval',
          direction: 'download',
        };
      }
      set((state) => ({ pendingOffer: null, transfers: { ...state.transfers, ...initialTransfers } }));

      const localMax = webrtcService.getMaxChunkSize();
      webrtcService.sendControl({
        type: 'file_accept',
        offerId,
        agreedChunkSize: Math.min(localMax, pendingOffer.supportedMaxChunkSize || localMax),
      });
    },

    rejectOffer: (offerId: string, reason = 'Declined by peer') => {
      set({ pendingOffer: null });
      webrtcService.sendControl({ type: 'file_reject', offerId, reason });
    },

    cancelTransfer: (fileId: string) => {
      const transfer = get().transfers[fileId];
      if (!transfer) return;
      webrtcService.sendControl({ type: 'transfer_cancel', offerId: transfer.offerId, reason: 'Cancelled by peer' });
      void cancelOfferLocally(transfer.offerId, 'Cancelled');
    },

    clearFinished: () => {
      set((state) => {
        const active: Record<string, TransferProgress> = {};
        for (const [id, transfer] of Object.entries(state.transfers)) {
          if (ACTIVE_STATUSES.includes(transfer.status)) {
            active[id] = transfer;
          }
        }
        return { transfers: active };
      });
    },

    resetSessionTransfers: (clearAll = true) => {
      outgoingOffer = null;
      void resetReceiver('Session terminated');

      if (clearAll) {
        set({ pendingOffer: null, transfers: {}, isSending: false });
        return;
      }
      set((state) => {
        const updated = { ...state.transfers };
        for (const [id, transfer] of Object.entries(updated)) {
          if (ACTIVE_STATUSES.includes(transfer.status)) {
            updated[id] = { ...transfer, status: 'failed', error: 'Connection lost', speedBytesPerSec: 0, etaSeconds: 0 };
          }
        }
        return { pendingOffer: null, transfers: updated, isSending: false };
      });
    },
  };
});
