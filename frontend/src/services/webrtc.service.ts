import type { SignalBody } from '../types/signaling.types';
import type { ControlMessage } from '../types/transfer.types';
import { signalingService } from './signaling.service';
import { isDebugLoggingEnabled, logger } from '../utils/logger';

type ControlMessageListener = (msg: ControlMessage) => void;
type BinaryChunkListener = (chunk: ArrayBuffer) => void;
type ConnectionStateListener = (state: RTCPeerConnectionState) => void;
type ErrorListener = (error: Error) => void;

// Direct P2P only: STUN for discovery, never TURN (see openspec/specs/webrtc-channel).
const STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:openrelay.metered.ca:80' },
];

// Send backpressure: pause above 512 KB buffered, resume when it drains to 64 KB.
const HIGH_WATER_MARK = 512 * 1024;
const LOW_WATER_MARK = 64 * 1024;

// 64 KiB keeps SCTP messages small enough to avoid fragmentation and head-of-line blocking.
const MAX_CHUNK_SIZE = 64 * 1024;

interface CandidateStats {
  id: string;
  type: 'local-candidate' | 'remote-candidate';
  candidateType?: string;
  protocol?: string;
  address?: string;
  port?: number;
}

interface CandidatePairStats {
  id: string;
  type: 'candidate-pair';
  nominated?: boolean;
  selected?: boolean;
  state?: string;
  localCandidateId: string;
  remoteCandidateId: string;
  currentRoundTripTime?: number;
  bytesSent?: number;
  bytesReceived?: number;
  packetsLost?: number;
}

export interface IcePairDiagnostics {
  state: string | undefined;
  currentRoundTripTime: number | undefined;
  bytesSent: number | undefined;
  bytesReceived: number | undefined;
  packetsLost: number | undefined;
  local: string;
  remote: string;
}

export interface ConnectionDiagnostics {
  connectionState: RTCPeerConnectionState;
  iceConnectionState: RTCIceConnectionState;
  icePair: IcePairDiagnostics | null;
}

declare global {
  interface Window {
    __webrtcService?: WebRTCService;
    __p2pDiag?: () => Promise<ConnectionDiagnostics | null>;
  }
}

function describeCandidate(candidate: CandidateStats | undefined): string {
  if (!candidate) return 'unknown';
  return `${candidate.candidateType ?? 'unknown'} (${candidate.protocol ?? '?'} ${candidate.address ?? '?'}:${candidate.port ?? '?'})`;
}

function toError(err: unknown, fallback: string): Error {
  return err instanceof Error ? err : new Error(fallback);
}

export class WebRTCService {
  private pc: RTCPeerConnection | null = null;
  private controlChannel: RTCDataChannel | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private drainResolve: (() => void) | null = null;
  private pendingCandidates: RTCIceCandidateInit[] = [];

  private controlListeners = new Set<ControlMessageListener>();
  private binaryListeners = new Set<BinaryChunkListener>();
  private stateListeners = new Set<ConnectionStateListener>();
  private errorListeners = new Set<ErrorListener>();

  constructor() {
    if (typeof window !== 'undefined' && isDebugLoggingEnabled) {
      window.__webrtcService = this;
      window.__p2pDiag = async () => {
        const diag = await this.getConnectionDiagnostics();
        console.table(diag?.icePair ?? diag);
        return diag;
      };
    }

    signalingService.onMessage((msg) => {
      if (msg.type === 'signal') {
        void this.handleRemoteSignal(msg);
      } else if (msg.type === 'peer_disconnected' || msg.type === 'pair_rejected') {
        logger.info('[WebRTC] Peer left or request ended, closing WebRTC session:', msg.type);
        this.close();
      }
    });
  }

  /**
   * Creates the peer connection for a new pair. Failures are reported through
   * onError listeners as well as by rejecting.
   */
  async startPair(initiator: boolean): Promise<void> {
    logger.info(`[WebRTC] Starting pair connection (initiator=${initiator})`);
    this.close();

    const pc = new RTCPeerConnection({ iceServers: STUN_SERVERS });
    this.pc = pc;

    pc.onconnectionstatechange = () => {
      logger.info(`[WebRTC] connectionState -> ${pc.connectionState}`);
      this.stateListeners.forEach((listener) => listener(pc.connectionState));
    };

    pc.oniceconnectionstatechange = () => {
      logger.debug(`[WebRTC] iceConnectionState -> ${pc.iceConnectionState}`);
    };

    pc.onicegatheringstatechange = () => {
      logger.debug(`[WebRTC] iceGatheringState -> ${pc.iceGatheringState}`);
    };

    pc.onsignalingstatechange = () => {
      logger.debug(`[WebRTC] signalingState -> ${pc.signalingState}`);
    };

    pc.onicecandidateerror = (event) => {
      // Individual STUN servers failing is normal; the connection state reports the outcome.
      logger.debug('[WebRTC] ICE candidate error:', {
        errorCode: event.errorCode,
        errorText: event.errorText,
        url: event.url,
      });
    };

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        logger.debug(
          `[WebRTC] Local candidate: type=${event.candidate.type}, proto=${event.candidate.protocol}, addr=${event.candidate.address ?? 'unknown'}:${event.candidate.port}`
        );
        signalingService.send({
          type: 'signal',
          signalType: 'ice-candidate',
          payload: event.candidate.toJSON(),
        });
      } else {
        logger.debug('[WebRTC] Local ICE candidate gathering completed');
      }
    };

    if (!initiator) {
      pc.ondatachannel = (event) => {
        logger.debug(`[WebRTC] Incoming data channel "${event.channel.label}"`);
        if (event.channel.label === 'p2p-control') {
          this.setupControlChannel(event.channel);
        } else if (event.channel.label === 'p2p-data') {
          this.setupDataChannel(event.channel);
        }
      };
      return;
    }

    try {
      this.setupControlChannel(pc.createDataChannel('p2p-control', { ordered: true }));
      this.setupDataChannel(pc.createDataChannel('p2p-data', { ordered: true }));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      signalingService.send({
        type: 'signal',
        signalType: 'offer',
        payload: { type: offer.type, sdp: offer.sdp },
      });
    } catch (err) {
      const error = toError(err, 'Failed to create the WebRTC offer');
      logger.error('[WebRTC] Failed to start pair as initiator:', error);
      this.reportError(error);
      throw error;
    }
  }

  private setupControlChannel(channel: RTCDataChannel): void {
    this.controlChannel = channel;

    channel.onopen = () => logger.info(`[WebRTC] Control channel "${channel.label}" open`);
    channel.onclose = () => logger.info(`[WebRTC] Control channel "${channel.label}" closed`);
    channel.onerror = (event) => logger.error(`[WebRTC] Control channel "${channel.label}" error:`, event);

    channel.onmessage = (event: MessageEvent<string>) => {
      let msg: ControlMessage;
      try {
        msg = JSON.parse(event.data) as ControlMessage;
      } catch (err) {
        logger.error('[WebRTC] Failed to parse control message:', err);
        return;
      }
      logger.debug('[WebRTC] Control message received:', msg.type, msg);
      this.controlListeners.forEach((listener) => listener(msg));
    };
  }

  private setupDataChannel(channel: RTCDataChannel): void {
    this.dataChannel = channel;
    channel.binaryType = 'arraybuffer';
    channel.bufferedAmountLowThreshold = LOW_WATER_MARK;

    const releaseDrainWait = () => {
      if (this.drainResolve) {
        const resolve = this.drainResolve;
        this.drainResolve = null;
        resolve();
      }
    };

    channel.onopen = () => logger.info(`[WebRTC] Data channel "${channel.label}" open`);
    channel.onclose = () => {
      logger.info(`[WebRTC] Data channel "${channel.label}" closed`);
      releaseDrainWait();
    };
    channel.onerror = (event) => {
      logger.error(`[WebRTC] Data channel "${channel.label}" error:`, event);
      releaseDrainWait();
    };
    channel.onbufferedamountlow = releaseDrainWait;

    channel.onmessage = (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (data instanceof ArrayBuffer) {
        this.binaryListeners.forEach((listener) => listener(data));
      }
    };
  }

  private async handleRemoteSignal(signal: SignalBody): Promise<void> {
    const pc = this.pc;
    if (!pc) {
      logger.warn(`[WebRTC] Received ${signal.signalType} without an active peer connection`);
      return;
    }

    try {
      if (signal.signalType === 'ice-candidate') {
        if (pc.remoteDescription?.type) {
          await pc.addIceCandidate(new RTCIceCandidate(signal.payload));
        } else {
          this.pendingCandidates.push(signal.payload);
        }
        return;
      }

      await pc.setRemoteDescription(new RTCSessionDescription(signal.payload));
      await this.flushPendingCandidates(pc);

      if (signal.signalType === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        signalingService.send({
          type: 'signal',
          signalType: 'answer',
          payload: { type: answer.type, sdp: answer.sdp },
        });
      }
    } catch (err) {
      const error = toError(err, `Failed to process remote ${signal.signalType}`);
      logger.error(`[WebRTC] Error processing remote ${signal.signalType}:`, error);
      // A failed candidate is recoverable (others may succeed); a failed offer/answer is not.
      if (signal.signalType !== 'ice-candidate') {
        this.reportError(error);
      }
    }
  }

  private async flushPendingCandidates(pc: RTCPeerConnection): Promise<void> {
    const queued = this.pendingCandidates;
    this.pendingCandidates = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        logger.warn('[WebRTC] Failed to add queued ICE candidate:', err);
      }
    }
  }

  private reportError(error: Error): void {
    this.errorListeners.forEach((listener) => listener(error));
  }

  sendControl(msg: ControlMessage): boolean {
    if (!this.controlChannel || this.controlChannel.readyState !== 'open') {
      logger.warn('[WebRTC] Control channel is not open, dropping message:', msg.type);
      return false;
    }
    this.controlChannel.send(JSON.stringify(msg));
    return true;
  }

  async sendChunk(chunk: ArrayBuffer): Promise<void> {
    const dc = this.dataChannel;
    if (!dc || dc.readyState !== 'open') {
      throw new Error('WebRTC data channel is not open');
    }

    // Wait for the buffer to drain. The persistent onbufferedamountlow handler
    // resolves drainResolve, and closing the channel releases it too.
    while (dc.bufferedAmount > HIGH_WATER_MARK) {
      if (dc.readyState !== 'open') {
        throw new Error('WebRTC data channel is not open');
      }
      await new Promise<void>((resolve) => {
        this.drainResolve = resolve;
      });
    }

    if (dc.readyState !== 'open') {
      throw new Error('WebRTC data channel is not open');
    }

    dc.send(chunk);
  }

  /**
   * Resolves once every queued chunk has left the data channel buffer, so that
   * a completion message cannot overtake trailing data.
   */
  async waitForBufferedAmountZero(timeoutMs = 15000): Promise<void> {
    const dc = this.dataChannel;
    if (!dc || dc.readyState !== 'open' || dc.bufferedAmount === 0) return;

    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('Timeout waiting for data channel buffer to drain'));
      }, timeoutMs);

      const checkInterval = setInterval(() => {
        if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
          cleanup();
          reject(new Error('WebRTC data channel is not open'));
        } else if (this.dataChannel.bufferedAmount === 0) {
          cleanup();
          resolve();
        }
      }, 50);

      const cleanup = () => {
        clearTimeout(timer);
        clearInterval(checkInterval);
      };
    });
  }

  /** Largest chunk dc.send() may carry: min(64 KiB, SCTP max message size). */
  getMaxChunkSize(): number {
    const sctpMax = this.pc?.sctp?.maxMessageSize;
    if (sctpMax && sctpMax > 0) {
      return Math.min(sctpMax, MAX_CHUNK_SIZE);
    }
    return MAX_CHUNK_SIZE;
  }

  isDataChannelReady(): boolean {
    return this.dataChannel?.readyState === 'open' && this.controlChannel?.readyState === 'open';
  }

  async getConnectionDiagnostics(): Promise<ConnectionDiagnostics | null> {
    const pc = this.pc;
    if (!pc) return null;

    const stats = await pc.getStats();
    let pair: CandidatePairStats | null = null;
    const candidates = new Map<string, CandidateStats>();

    for (const report of stats.values() as IterableIterator<RTCStats>) {
      if (report.type === 'candidate-pair') {
        const candidatePair = report as unknown as CandidatePairStats;
        if (candidatePair.nominated || candidatePair.selected || candidatePair.state === 'succeeded') {
          pair = candidatePair;
        }
      } else if (report.type === 'local-candidate' || report.type === 'remote-candidate') {
        candidates.set(report.id, report as unknown as CandidateStats);
      }
    }

    return {
      connectionState: pc.connectionState,
      iceConnectionState: pc.iceConnectionState,
      icePair: pair
        ? {
            state: pair.state,
            currentRoundTripTime: pair.currentRoundTripTime,
            bytesSent: pair.bytesSent,
            bytesReceived: pair.bytesReceived,
            packetsLost: pair.packetsLost,
            local: describeCandidate(candidates.get(pair.localCandidateId)),
            remote: describeCandidate(candidates.get(pair.remoteCandidateId)),
          }
        : null,
    };
  }

  onControlMessage(listener: ControlMessageListener): () => void {
    this.controlListeners.add(listener);
    return () => this.controlListeners.delete(listener);
  }

  onBinaryChunk(listener: BinaryChunkListener): () => void {
    this.binaryListeners.add(listener);
    return () => this.binaryListeners.delete(listener);
  }

  onStateChange(listener: ConnectionStateListener): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  /** Unrecoverable signaling or setup failures (bad offer/answer, offer creation). */
  onError(listener: ErrorListener): () => void {
    this.errorListeners.add(listener);
    return () => this.errorListeners.delete(listener);
  }

  close(): void {
    // Release a pending drain wait so sendChunk callers see the closed channel and fail
    if (this.drainResolve) {
      this.drainResolve();
      this.drainResolve = null;
    }
    if (this.controlChannel) {
      this.controlChannel.close();
      this.controlChannel = null;
    }
    if (this.dataChannel) {
      this.dataChannel.close();
      this.dataChannel = null;
    }
    if (this.pc) {
      this.pc.close();
      this.pc = null;
    }
    this.pendingCandidates = [];
  }
}

export const webrtcService = new WebRTCService();
