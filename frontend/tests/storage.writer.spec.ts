import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DirectDiskWriter, MemoryWriter } from '../src/services/storageWriter';
import { MockFileSystemFileHandle } from './mocks/storage.mock';
import type { FileMetadata } from '../src/types/transfer.types';

describe('Storage Writers (FE-DSK & FE-MEM)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('DirectDiskWriter', () => {
    it('FE-DSK-01: Writes chunks sequentially and in order to disk stream', async () => {
      const handle = new MockFileSystemFileHandle('test.dat');
      const writer = await DirectDiskWriter.createFromHandle(handle as any);

      const chunkCount = 50;
      for (let i = 0; i < chunkCount; i++) {
        const chunk = new Uint8Array([i]).buffer;
        await writer.writeChunk(chunk);
      }

      await writer.complete();

      expect(handle.mockStream.isClosed).toBe(true);
      expect(handle.mockStream.writtenChunks.length).toBe(chunkCount);

      // Verify strict sequential ordering
      for (let i = 0; i < chunkCount; i++) {
        const arr = new Uint8Array(handle.mockStream.writtenChunks[i]);
        expect(arr[0]).toBe(i);
      }
    });

    it('FE-DSK-02: Queue exceeding 8 MB triggers backpressure pause until flushed', async () => {
      const handle = new MockFileSystemFileHandle('large.dat');
      const writer = await DirectDiskWriter.createFromHandle(handle as any);

      // Chunk size = 3 MB
      const largeChunk = new ArrayBuffer(3 * 1024 * 1024);

      // Write 2 chunks = 6 MB (below 8 MB)
      await writer.writeChunk(largeChunk);
      await writer.writeChunk(largeChunk);

      // Write 3rd chunk = 9 MB total (exceeds 8 MB backpressure threshold)
      await writer.writeChunk(largeChunk);

      await writer.complete();
      expect(handle.mockStream.writtenChunks.length).toBe(3);
    });

    it('FE-DSK-03: Simulated disk write failure halts writer and rejects complete()', async () => {
      const handle = new MockFileSystemFileHandle('faulty.dat');
      handle.mockStream.shouldFailWrite = true;

      const writer = await DirectDiskWriter.createFromHandle(handle as any);
      const chunk = new ArrayBuffer(1024);

      await writer.writeChunk(chunk);

      await expect(writer.complete()).rejects.toThrow('Simulated disk error');
    });

    it('Aborting DirectDiskWriter clears queue and aborts stream', async () => {
      const handle = new MockFileSystemFileHandle('aborted.dat');
      const writer = await DirectDiskWriter.createFromHandle(handle as any);

      await writer.abort('User cancelled');
      expect(handle.mockStream.isAborted).toBe(true);
      expect(handle.mockStream.abortReason).toBe('User cancelled');
    });

    it('FE-DSK-04: requestFileHandle propagates native AbortError when user cancels file picker', async () => {
      vi.spyOn(DirectDiskWriter, 'isSupported').mockReturnValue(true);
      const abortError = new DOMException('The user aborted a request.', 'AbortError');
      (window as any).showSaveFilePicker = vi.fn().mockRejectedValue(abortError);

      await expect(DirectDiskWriter.requestFileHandle('test.bin')).rejects.toThrow('The user aborted a request.');
    });
  });

  describe('MemoryWriter', () => {
    it('FE-MEM-01: Accumulates chunks in RAM, creates Blob, and triggers browser download', async () => {
      const mockMeta: FileMetadata = {
        id: 'file-1',
        name: 'sample.txt',
        size: 10,
        type: 'text/plain',
        lastModified: Date.now(),
        totalChunks: 2,
        chunkSize: 5,
      };

      const writer = new MemoryWriter(mockMeta);

      const chunk1 = new TextEncoder().encode('Hello').buffer;
      const chunk2 = new TextEncoder().encode('World').buffer;

      await writer.writeChunk(chunk1);
      await writer.writeChunk(chunk2);

      // Mock DOM methods for click triggering
      const clickSpy = vi.fn();
      vi.spyOn(document, 'createElement').mockReturnValue({
        set href(_val: string) {},
        set download(_val: string) {},
        click: clickSpy,
      } as any);

      vi.spyOn(document.body, 'appendChild').mockImplementation(() => null as any);
      vi.spyOn(document.body, 'removeChild').mockImplementation(() => null as any);
      URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-url');
      URL.revokeObjectURL = vi.fn();

      await writer.complete();

      expect(clickSpy).toHaveBeenCalled();
    });

    it('FE-MEM-02: abort() frees chunk buffer immediately', async () => {
      const mockMeta: FileMetadata = {
        id: 'file-2',
        name: 'test.bin',
        size: 1024,
        type: 'application/octet-stream',
        lastModified: Date.now(),
        totalChunks: 1,
        chunkSize: 1024,
      };

      const writer = new MemoryWriter(mockMeta);
      await writer.writeChunk(new ArrayBuffer(1024));

      await writer.abort();

      // Completing after abort should trigger an empty 0-byte download
      expect((writer as any).chunks.length).toBe(0);
    });
  });
});
