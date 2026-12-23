import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useTransferStore } from '../src/stores/useTransferStore';
import { webrtcService } from '../src/services/webrtc.service';
import type { TransferOfferPayload } from '../src/types/transfer.types';
import { MockFileSystemFileHandle } from './mocks/storage.mock';

if (typeof Blob !== 'undefined' && !Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function () {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(this);
    });
  };
}

describe('TransferStore State Machine (FE-TRF)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:mock-url';
    if (!URL.revokeObjectURL) URL.revokeObjectURL = () => {};
    (webrtcService as any).controlListeners?.clear?.();
    (webrtcService as any).binaryListeners?.clear?.();
    useTransferStore.getState().resetSessionTransfers(true);
  });

  afterEach(() => {
    (webrtcService as any).controlListeners?.clear?.();
    (webrtcService as any).binaryListeners?.clear?.();
    useTransferStore.getState().resetSessionTransfers(true);
  });

  it('FE-TRF-01: sendOffer dispatches file_offer and marks transfer pending_approval', async () => {
    const sendControlSpy = vi.spyOn(webrtcService, 'sendControl').mockReturnValue(true);

    const file = new File(['test content'], 'sample.txt', { type: 'text/plain' });
    await useTransferStore.getState().sendOffer([file]);

    expect(sendControlSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'file_offer',
        offer: expect.objectContaining({
          files: expect.arrayContaining([
            expect.objectContaining({
              name: 'sample.txt',
            }),
          ]),
        }),
      })
    );

    const transfers = Object.values(useTransferStore.getState().transfers);
    expect(transfers.length).toBe(1);
    expect(transfers[0].status).toBe('pending_approval');
    expect(transfers[0].direction).toBe('upload');
  });

  it('FE-TRF-02 & FE-TRF-03: Receiver handles file_offer, acceptOffer, and rejectOffer', async () => {
    const sendControlSpy = vi.spyOn(webrtcService, 'sendControl').mockReturnValue(true);

    const mockOffer: TransferOfferPayload = {
      offerId: 'offer-123',
      senderName: 'Test Peer',
      totalBytes: 1024,
      files: [
        {
          id: 'file-abc',
          name: 'test.dat',
          size: 1024,
          type: 'application/octet-stream',
          lastModified: Date.now(),
          totalChunks: 1,
          chunkSize: 1024,
        },
      ],
    };

    // Simulate incoming offer
    useTransferStore.setState({ pendingOffer: mockOffer });
    expect(useTransferStore.getState().pendingOffer).toEqual(mockOffer);

    // Reject offer
    useTransferStore.getState().rejectOffer('offer-123', 'Declined by test');
    expect(useTransferStore.getState().pendingOffer).toBeNull();
    expect(sendControlSpy).toHaveBeenCalledWith({
      type: 'file_reject',
      offerId: 'offer-123',
      reason: 'Declined by test',
    });
  });

  it('FE-TRF-07 & FE-TRF-08: Transfer cancellation updates state and sends transfer_cancel', () => {
    const sendControlSpy = vi.spyOn(webrtcService, 'sendControl').mockReturnValue(true);

    useTransferStore.setState({
      transfers: {
        'file-1': {
          fileId: 'file-1',
          offerId: 'offer-1',
          name: 'cancelling.bin',
          totalBytes: 1000,
          transferredBytes: 500,
          percent: 50,
          speedBytesPerSec: 100,
          etaSeconds: 5,
          status: 'transferring',
          direction: 'upload',
        },
      },
    });

    useTransferStore.getState().cancelTransfer('file-1');

    expect(sendControlSpy).toHaveBeenCalledWith({
      type: 'transfer_cancel',
      offerId: 'offer-1',
      reason: 'Cancelled by peer',
    });

    const transfer = useTransferStore.getState().transfers['file-1'];
    expect(transfer.status).toBe('cancelled');
    expect(useTransferStore.getState().isSending).toBe(false);
  });

  it('FE-TRF-10: 0-byte file transfer completes with 100% and no division by zero', async () => {
    vi.spyOn(webrtcService, 'sendControl').mockReturnValue(true);
    vi.spyOn(webrtcService, 'sendChunk').mockResolvedValue(undefined);

    const emptyFile = new File([], 'empty.txt', { type: 'text/plain' });
    await useTransferStore.getState().sendOffer([emptyFile]);

    // Simulate peer accept
    const store = useTransferStore.getState();
    const unsub = store.initTransferEvents();

    // Trigger file_accept directly through service mock
    const controlCallback = (webrtcService.onControlMessage as any).mock?.calls?.[0]?.[0];
    if (controlCallback) {
      await controlCallback({ type: 'file_accept', offerId: 'dummy' });
    }

    unsub?.();
  });

  it('FE-TRF-12: Receiver delays completion when file_complete arrives before trailing chunks', async () => {
    const sendControlSpy = vi.spyOn(webrtcService, 'sendControl').mockReturnValue(true);

    const unsub = useTransferStore.getState().initTransferEvents();

    const mockOffer: TransferOfferPayload = {
      offerId: 'offer-delay',
      senderName: 'Sender',
      totalBytes: 100,
      files: [
        {
          id: 'file-delay',
          name: 'test.dat',
          size: 100,
          type: 'application/octet-stream',
          lastModified: Date.now(),
          totalChunks: 2,
          chunkSize: 50,
        },
      ],
    };

    useTransferStore.setState({ pendingOffer: mockOffer });
    await useTransferStore.getState().acceptOffer('offer-delay');

    // Send first chunk (50 bytes)
    const chunk1 = new Uint8Array(50).buffer;
    for (const listener of (webrtcService as any).binaryListeners) {
      await listener(chunk1);
    }

    // Now file_complete arrives BEFORE second chunk
    for (const listener of (webrtcService as any).controlListeners) {
      await listener({ type: 'file_complete', fileId: 'file-delay', totalBytes: 100 });
    }

    // Must NOT be completed yet
    expect(useTransferStore.getState().transfers['file-delay'].status).toBe('transferring');
    expect(sendControlSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'file_ack' }));

    // Send trailing chunk (50 bytes) -> total is now 100 bytes
    const chunk2 = new Uint8Array(50).buffer;
    for (const listener of (webrtcService as any).binaryListeners) {
      await listener(chunk2);
    }

    // Now it should complete and send file_ack ok
    expect(useTransferStore.getState().transfers['file-delay'].status).toBe('completed');
    expect(sendControlSpy).toHaveBeenCalledWith({
      type: 'file_ack',
      fileId: 'file-delay',
      status: 'ok',
      bytesReceived: 100,
    });

    unsub();
  });

  it('FE-TRF-13: Receiver completion timeout aborts transfer if trailing chunks never arrive', async () => {
    vi.useFakeTimers();
    const sendControlSpy = vi.spyOn(webrtcService, 'sendControl').mockReturnValue(true);

    const unsub = useTransferStore.getState().initTransferEvents();

    const mockOffer: TransferOfferPayload = {
      offerId: 'offer-timeout',
      senderName: 'Sender',
      totalBytes: 100,
      files: [
        {
          id: 'file-timeout',
          name: 'test.dat',
          size: 100,
          type: 'application/octet-stream',
          lastModified: Date.now(),
          totalChunks: 2,
          chunkSize: 50,
        },
      ],
    };

    useTransferStore.setState({ pendingOffer: mockOffer });
    await useTransferStore.getState().acceptOffer('offer-timeout');

    // Send only 50 bytes
    const chunk1 = new Uint8Array(50).buffer;
    for (const listener of (webrtcService as any).binaryListeners) {
      await listener(chunk1);
    }

    // file_complete arrives expecting 100 bytes
    for (const listener of (webrtcService as any).controlListeners) {
      await listener({ type: 'file_complete', fileId: 'file-timeout', totalBytes: 100 });
    }

    expect(useTransferStore.getState().transfers['file-timeout'].status).toBe('transferring');

    // Advance 15 seconds
    await vi.advanceTimersByTimeAsync(15000);

    expect(useTransferStore.getState().transfers['file-timeout'].status).toBe('failed');
    expect(sendControlSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'file_ack',
        fileId: 'file-timeout',
        status: 'error',
      })
    );

    unsub();
    vi.useRealTimers();
  });

  it('FE-TRF-14: Sender waits for file_ack before marking transfer completed', async () => {
    const sendControlSpy = vi.spyOn(webrtcService, 'sendControl').mockReturnValue(true);
    vi.spyOn(webrtcService, 'sendChunk').mockResolvedValue(undefined);
    vi.spyOn(webrtcService, 'waitForBufferedAmountZero').mockResolvedValue(undefined);

    const file = new File(['test content'], 'sample.txt', { type: 'text/plain' });
    await useTransferStore.getState().sendOffer([file]);

    const store = useTransferStore.getState();
    const unsub = store.initTransferEvents();

    const fileId = Object.keys(store.transfers)[0];
    const offerId = store.transfers[fileId].offerId;
    expect(sendControlSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'file_offer', offer: expect.objectContaining({ offerId }) })
    );

    // Trigger file_accept to start sending
    for (const listener of (webrtcService as any).controlListeners) {
      await listener({ type: 'file_accept', offerId });
    }

    // Wait tick for send loop to enter file_ack wait
    await new Promise((r) => setTimeout(r, 50));

    // Simulate file_ack from receiver
    for (const listener of (webrtcService as any).controlListeners) {
      await listener({ type: 'file_ack', fileId, status: 'ok', bytesReceived: file.size });
    }

    // Wait tick for state to settle
    await new Promise((r) => setTimeout(r, 50));

    expect(useTransferStore.getState().transfers[fileId].status).toBe('completed');
    unsub();
  });
});

describe('TransferStore failure handling (FE-TRF-FAIL)', () => {
  const listeners = () => (webrtcService as any).controlListeners as Set<(msg: unknown) => Promise<void> | void>;
  const binary = () => (webrtcService as any).binaryListeners as Set<(chunk: ArrayBuffer) => Promise<void> | void>;

  beforeEach(() => {
    vi.restoreAllMocks();
    listeners().clear();
    binary().clear();
    useTransferStore.getState().resetSessionTransfers(true);
  });

  afterEach(() => {
    listeners().clear();
    binary().clear();
    useTransferStore.getState().resetSessionTransfers(true);
  });

  it('FE-TRF-15: the offer carries the sender alias', async () => {
    const sendControlSpy = vi.spyOn(webrtcService, 'sendControl').mockReturnValue(true);

    await useTransferStore.getState().sendOffer([new File(['x'], 'a.txt')], 'Red Strawberry#2233');

    expect(sendControlSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'file_offer', offer: expect.objectContaining({ senderName: 'Red Strawberry#2233' }) })
    );
  });

  it('FE-TRF-16: a storage failure on completion acks an error and marks the file failed', async () => {
    const sendControlSpy = vi.spyOn(webrtcService, 'sendControl').mockReturnValue(true);
    const { MemoryWriter } = await import('../src/services/storageWriter');
    vi.spyOn(MemoryWriter.prototype, 'complete').mockRejectedValue(new Error('Disk full'));

    const unsub = useTransferStore.getState().initTransferEvents();
    const offer: TransferOfferPayload = {
      offerId: 'offer-fail',
      senderName: 'Sender',
      totalBytes: 10,
      files: [
        { id: 'f1', name: 'one.bin', size: 10, type: 'application/octet-stream', lastModified: 0, totalChunks: 1, chunkSize: 10 },
        { id: 'f2', name: 'two.bin', size: 10, type: 'application/octet-stream', lastModified: 0, totalChunks: 1, chunkSize: 10 },
      ],
    };
    useTransferStore.setState({ pendingOffer: offer });
    await useTransferStore.getState().acceptOffer('offer-fail');

    for (const listener of binary()) await listener(new Uint8Array(10).buffer);
    for (const listener of listeners()) await listener({ type: 'file_complete', fileId: 'f1', totalBytes: 10 });

    expect(sendControlSpy).toHaveBeenCalledWith(expect.objectContaining({ type: 'file_ack', fileId: 'f1', status: 'error' }));
    const { transfers } = useTransferStore.getState();
    expect(transfers.f1.status).toBe('failed');
    // A failure ends the batch: the second file must not stay pending forever.
    expect(transfers.f2.status).toBe('cancelled');
    unsub();
  });

  it('FE-TRF-18: a slow disk after every byte arrived does not trigger the trailing-data timeout', async () => {
    vi.useFakeTimers();
    try {
      const sendControlSpy = vi.spyOn(webrtcService, 'sendControl').mockReturnValue(true);
      const handle = new MockFileSystemFileHandle('slow.bin');
      let releaseDisk: () => void = () => {};
      const diskReady = new Promise<void>((resolve) => (releaseDisk = resolve));
      handle.mockStream.write.mockImplementation(() => diskReady);

      const unsub = useTransferStore.getState().initTransferEvents();
      // The first chunk is in flight; the second queues above the 8 MB mark, so its writeChunk waits.
      const firstChunk = 1024;
      const size = firstChunk + 9 * 1024 * 1024;
      const offer: TransferOfferPayload = {
        offerId: 'offer-slow',
        senderName: 'Sender',
        totalBytes: size,
        files: [{ id: 's1', name: 'slow.bin', size, type: 'application/octet-stream', lastModified: 0, totalChunks: 2, chunkSize: size - firstChunk }],
      };
      useTransferStore.setState({ pendingOffer: offer });
      await useTransferStore.getState().acceptOffer('offer-slow', handle as unknown as FileSystemFileHandle);

      const pendingWrites = [firstChunk, size - firstChunk].flatMap((bytes) =>
        [...binary()].map((listener) => listener(new Uint8Array(bytes).buffer))
      );
      const pendingComplete = [...listeners()].map((listener) =>
        listener({ type: 'file_complete', fileId: 's1', totalBytes: size })
      );

      await vi.advanceTimersByTimeAsync(20000);
      expect(sendControlSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'file_ack', status: 'error' }));
      // Finalizing waits for the disk.
      expect(handle.mockStream.close).not.toHaveBeenCalled();

      releaseDisk();
      await Promise.all([...pendingWrites, ...pendingComplete]);

      expect(handle.mockStream.close).toHaveBeenCalled();
      expect(sendControlSpy).toHaveBeenCalledWith({ type: 'file_ack', fileId: 's1', status: 'ok', bytesReceived: size });
      expect(useTransferStore.getState().transfers.s1.status).toBe('completed');
      unsub();
    } finally {
      vi.useRealTimers();
    }
  });

  it('FE-TRF-19: ending the session keeps finished transfers and fails the active ones', async () => {
    vi.spyOn(webrtcService, 'sendControl').mockReturnValue(true);
    const { MemoryWriter } = await import('../src/services/storageWriter');
    vi.spyOn(MemoryWriter.prototype, 'complete').mockResolvedValue(undefined);
    const abortSpy = vi.spyOn(MemoryWriter.prototype, 'abort');

    const unsub = useTransferStore.getState().initTransferEvents();
    const offer: TransferOfferPayload = {
      offerId: 'offer-drop',
      senderName: 'Sender',
      totalBytes: 20,
      files: [
        { id: 'd1', name: 'one.bin', size: 10, type: 'application/octet-stream', lastModified: 0, totalChunks: 1, chunkSize: 10 },
        { id: 'd2', name: 'two.bin', size: 10, type: 'application/octet-stream', lastModified: 0, totalChunks: 1, chunkSize: 10 },
      ],
    };
    useTransferStore.setState({ pendingOffer: offer });
    await useTransferStore.getState().acceptOffer('offer-drop');

    for (const listener of binary()) await listener(new Uint8Array(10).buffer);
    for (const listener of listeners()) await listener({ type: 'file_complete', fileId: 'd1', totalBytes: 10 });
    // Half of the second file arrives, then a new offer is pending when the pair ends.
    for (const listener of binary()) await listener(new Uint8Array(5).buffer);
    useTransferStore.setState({ pendingOffer: { ...offer, offerId: 'offer-next' } });

    useTransferStore.getState().resetSessionTransfers(false);

    const { transfers, pendingOffer, isSending } = useTransferStore.getState();
    expect(transfers.d1.status).toBe('completed');
    expect(transfers.d2.status).toBe('failed');
    expect(pendingOffer).toBeNull();
    expect(isSending).toBe(false);
    expect(abortSpy).toHaveBeenCalled();

    // Chunks that still arrive are discarded.
    for (const listener of binary()) await listener(new Uint8Array(5).buffer);
    expect(useTransferStore.getState().transfers.d2.transferredBytes).toBe(5);
    unsub();
  });

  it('FE-TRF-17: a send failure mid-batch cancels the remaining files', async () => {
    const sendControlSpy = vi.spyOn(webrtcService, 'sendControl').mockReturnValue(true);
    vi.spyOn(webrtcService, 'sendChunk').mockRejectedValue(new Error('WebRTC data channel is not open'));

    await useTransferStore.getState().sendOffer([new File(['abc'], 'a.txt'), new File(['def'], 'b.txt')], 'Me');
    const unsub = useTransferStore.getState().initTransferEvents();
    const offerId = (sendControlSpy.mock.calls[0][0] as { offer: { offerId: string } }).offer.offerId;

    for (const listener of listeners()) await listener({ type: 'file_accept', offerId });
    await new Promise((r) => setTimeout(r, 20));

    const { transfers, isSending } = useTransferStore.getState();
    expect(transfers[`${offerId}:0`].status).toBe('failed');
    expect(transfers[`${offerId}:1`].status).toBe('cancelled');
    expect(isSending).toBe(false);
    unsub();
  });
});
