export type TransferStatus =
  | 'idle'
  | 'pending_approval'
  | 'transferring'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface FileMetadata {
  id: string;
  name: string;
  size: number;
  type: string;
  lastModified: number;
  totalChunks: number;
  chunkSize: number;
}

export interface TransferOfferPayload {
  offerId: string;
  senderName: string;
  files: FileMetadata[];
  totalBytes: number;
  supportedMaxChunkSize?: number;
}

// DataChannel Control Messages
export type ControlMessageType =
  | 'file_offer'
  | 'file_accept'
  | 'file_reject'
  | 'file_complete'
  | 'file_ack'
  | 'transfer_cancel';

export interface FileOfferControlMessage {
  type: 'file_offer';
  offer: TransferOfferPayload;
}

export interface FileAcceptControlMessage {
  type: 'file_accept';
  offerId: string;
  agreedChunkSize?: number;
}

export interface FileRejectControlMessage {
  type: 'file_reject';
  offerId: string;
  reason?: string;
}

export interface FileCompleteControlMessage {
  type: 'file_complete';
  fileId: string;
  totalBytes?: number;
}

export interface FileAckControlMessage {
  type: 'file_ack';
  fileId: string;
  status: 'ok' | 'error';
  bytesReceived?: number;
  error?: string;
}

export interface TransferCancelControlMessage {
  type: 'transfer_cancel';
  offerId: string;
  reason?: string;
}

export type ControlMessage =
  | FileOfferControlMessage
  | FileAcceptControlMessage
  | FileRejectControlMessage
  | FileCompleteControlMessage
  | FileAckControlMessage
  | TransferCancelControlMessage;

export interface TransferProgress {
  fileId: string;
  offerId: string;
  name: string;
  totalBytes: number;
  transferredBytes: number;
  percent: number;
  speedBytesPerSec: number;
  etaSeconds: number;
  status: TransferStatus;
  direction: 'upload' | 'download';
  error?: string;
}
