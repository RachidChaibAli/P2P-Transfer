import { vi } from 'vitest';

export class MockFileSystemWritableFileStream {
  writtenChunks: ArrayBuffer[] = [];
  isClosed = false;
  isAborted = false;
  abortReason?: string;
  shouldFailWrite = false;

  write = vi.fn(async (data: ArrayBuffer): Promise<void> => {
    if (this.shouldFailWrite) {
      throw new Error('Disk write I/O failure: Simulated disk error');
    }
    this.writtenChunks.push(data);
  });

  close = vi.fn(async (): Promise<void> => {
    this.isClosed = true;
  });

  abort = vi.fn(async (reason?: string): Promise<void> => {
    this.isAborted = true;
    this.abortReason = reason;
  });
}

export class MockFileSystemFileHandle {
  kind = 'file' as const;
  name: string;
  mockStream: MockFileSystemWritableFileStream;

  constructor(name = 'test-file.bin') {
    this.name = name;
    this.mockStream = new MockFileSystemWritableFileStream();
  }

  createWritable = vi.fn(async (): Promise<MockFileSystemWritableFileStream> => {
    return this.mockStream;
  });
}

