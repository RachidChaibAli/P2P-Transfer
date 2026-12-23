import type { FileMetadata } from '../types/transfer.types';
import { logger } from '../utils/logger';

export interface IStorageWriter {
  writeChunk(chunk: ArrayBuffer): Promise<void>;
  complete(): Promise<void>;
  abort(reason?: string): Promise<void>;
}

declare global {
  interface Window {
    /** File System Access API (Chromium). Not in the TypeScript DOM lib yet. */
    showSaveFilePicker?: (options?: { suggestedName?: string }) => Promise<FileSystemFileHandle>;
  }
}

/** Above this many queued bytes, writeChunk waits for the disk to catch up. */
const DISK_QUEUE_HIGH_WATER_MARK = 8 * 1024 * 1024;

/**
 * Direct disk writer using Chromium's File System Access API.
 * Uses a non-blocking queue to flush chunks sequentially to disk.
 */
export class DirectDiskWriter implements IStorageWriter {
  private writable: FileSystemWritableFileStream | null = null;
  private writeQueue: ArrayBuffer[] = [];
  private queuedBytes = 0;
  private isFlushing = false;
  private flushPromiseResolve: (() => void) | null = null;
  private hasError: Error | null = null;
  private flushCount = 0;
  private totalWriteMs = 0;

  constructor(private fileHandle: FileSystemFileHandle) {}

  static isSupported(): boolean {
    return typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function' && window.isSecureContext;
  }

  /**
   * Must be called synchronously inside a user gesture (e.g. click event handler).
   * Propagates native AbortError if the user cancels the OS file picker.
   */
  static async requestFileHandle(suggestedName: string): Promise<FileSystemFileHandle | null> {
    if (!this.isSupported() || !window.showSaveFilePicker) return null;
    return await window.showSaveFilePicker({ suggestedName });
  }

  static async createFromHandle(handle: FileSystemFileHandle): Promise<DirectDiskWriter> {
    const writer = new DirectDiskWriter(handle);
    await writer.init();
    return writer;
  }

  private async init(): Promise<void> {
    this.writable = await this.fileHandle.createWritable();
  }

  async writeChunk(chunk: ArrayBuffer): Promise<void> {
    if (this.hasError) throw this.hasError;
    this.writeQueue.push(chunk);
    this.queuedBytes += chunk.byteLength;

    if (!this.isFlushing) {
      this.flushQueue();
    }

    // Backpressure: wait for the flush loop to drain the queue.
    if (this.queuedBytes > DISK_QUEUE_HIGH_WATER_MARK) {
      logger.debug(`[DirectDiskWriter] Queue at ${this.queuedBytes} bytes, waiting for disk`);
      const stallStart = performance.now();
      await new Promise<void>((resolve) => {
        const prevResolve = this.flushPromiseResolve;
        this.flushPromiseResolve = () => {
          prevResolve?.();
          resolve();
        };
      });
      logger.debug(`[DirectDiskWriter] Queue drained after ${Math.round(performance.now() - stallStart)}ms`);
    }
  }

  private async flushQueue(): Promise<void> {
    if (this.isFlushing || !this.writable) return;
    this.isFlushing = true;

    try {
      while (this.writeQueue.length > 0) {
        const chunk = this.writeQueue.shift()!;
        this.queuedBytes -= chunk.byteLength;
        const t0 = performance.now();
        await this.writable.write(chunk);
        const t1 = performance.now();
        const duration = t1 - t0;
        this.totalWriteMs += duration;
        this.flushCount++;

        if (duration > 50) {
          logger.debug(`[DirectDiskWriter] Slow write: chunk #${this.flushCount} took ${duration.toFixed(1)}ms, ${this.queuedBytes} bytes queued`);
        }
      }
    } catch (err) {
      this.hasError = err instanceof Error ? err : new Error('Disk write failed');
      logger.error('Disk stream flush failed:', err);
    } finally {
      this.isFlushing = false;
      if (this.flushPromiseResolve && this.writeQueue.length === 0) {
        this.flushPromiseResolve();
        this.flushPromiseResolve = null;
      }
    }
  }

  async complete(): Promise<void> {
    // Wait for any remaining chunks to be flushed to disk
    while (this.writeQueue.length > 0 || this.isFlushing) {
      if (this.hasError) throw this.hasError;
      await new Promise<void>((resolve) => {
        // Chain onto a writeChunk still waiting for the drain, so it is released too.
        const prevResolve = this.flushPromiseResolve;
        this.flushPromiseResolve = () => {
          prevResolve?.();
          resolve();
        };
        // Guard against race: if flush finished between the while-check and here,
        // re-kick the queue or resolve immediately if already drained.
        if (!this.isFlushing && this.writeQueue.length > 0) {
          this.flushQueue();
        } else if (!this.isFlushing && this.writeQueue.length === 0) {
          const release = this.flushPromiseResolve;
          this.flushPromiseResolve = null;
          release();
        }
      });
    }

    if (this.hasError) throw this.hasError;

    if (this.writable) {
      logger.debug(`[DirectDiskWriter] File complete: ${this.totalWriteMs.toFixed(1)}ms of disk I/O over ${this.flushCount} chunks`);
      await this.writable.close();
      this.writable = null;
    }
  }

  async abort(reason?: string): Promise<void> {
    this.writeQueue = [];
    if (this.writable) {
      try {
        await this.writable.abort(reason);
      } catch (err) {
        logger.warn('Error while aborting writable stream:', err);
      }
      this.writable = null;
    }
  }
}

/**
 * In-memory fallback writer: accumulates binary chunks and triggers
 * an automatic browser download via Object URL on completion.
 */
export class MemoryWriter implements IStorageWriter {
  private chunks: ArrayBuffer[] = [];

  constructor(private metadata: FileMetadata) {
    logger.debug(`[MemoryWriter] Buffering "${metadata.name}" (${metadata.size} bytes) in memory`);
  }

  async writeChunk(chunk: ArrayBuffer): Promise<void> {
    this.chunks.push(chunk);
  }

  async complete(): Promise<void> {
    const blob = new Blob(this.chunks, { type: this.metadata.type || 'application/octet-stream' });
    this.chunks = [];

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.metadata.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 10000);
  }

  async abort(): Promise<void> {
    this.chunks = [];
  }
}
