import type { ClientMessage, ConnectionState, ServerMessage } from '../types/signaling.types';
import { logger } from '../utils/logger';

type MessageListener = (msg: ServerMessage) => void;
type StatusListener = (state: ConnectionState) => void;

const INITIAL_RECONNECT_DELAY_MS = 1000;
const MAX_RECONNECT_DELAY_MS = 30000;

export class SignalingService {
  private ws: WebSocket | null = null;
  private messageListeners = new Set<MessageListener>();
  private statusListeners = new Set<StatusListener>();
  private isExplicitDisconnect = false;
  private reconnectTimer: number | null = null;
  private reconnectAttempts = 0;
  private url: string;

  constructor() {
    // Secure context only: nginx (production) and the Vite dev server (basic SSL)
    // both terminate TLS and proxy /ws to the FastAPI backend.
    this.url = `wss://${window.location.host}/ws`;
  }

  connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.CONNECTING || this.ws.readyState === WebSocket.OPEN)) {
      return;
    }

    this.isExplicitDisconnect = false;
    logger.info('[Signaling] Connecting to', this.url);
    this.emitStatus('connecting');
    this.ws = new WebSocket(this.url);

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      logger.info('[Signaling] Connected');
      this.emitStatus('connected');
    };

    this.ws.onmessage = (event: MessageEvent<string>) => {
      let data: ServerMessage;
      try {
        data = JSON.parse(event.data) as ServerMessage;
      } catch (err) {
        logger.error('[Signaling] Failed to parse server message:', err);
        return;
      }
      logger.debug('[Signaling] Received', data.type, data);
      this.messageListeners.forEach((listener) => listener(data));
    };

    this.ws.onclose = (event) => {
      const reconnecting = !this.isExplicitDisconnect;
      logger.warn('[Signaling] WebSocket closed:', {
        code: event.code,
        reason: event.reason || '(none)',
        wasClean: event.wasClean,
        reconnecting,
      });
      this.ws = null;
      this.emitStatus('disconnected');
      if (reconnecting && !this.reconnectTimer) {
        const delay = Math.min(INITIAL_RECONNECT_DELAY_MS * 2 ** this.reconnectAttempts, MAX_RECONNECT_DELAY_MS);
        this.reconnectAttempts++;
        logger.info(`[Signaling] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts})`);
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          this.connect();
        }, delay);
      }
    };

    this.ws.onerror = (event) => {
      // The close event that follows drives reconnection and the UI state.
      logger.error('[Signaling] WebSocket error:', event);
    };
  }

  disconnect(): void {
    this.isExplicitDisconnect = true;
    this.reconnectAttempts = 0;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  /**
   * Sends a message to the signaling server.
   * Returns false when the socket is not open; callers that change UI state
   * based on the message must handle that case.
   */
  send(message: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      logger.warn(`[Signaling] Cannot send "${message.type}": WebSocket is not open`);
      return false;
    }
    logger.debug('[Signaling] Sending', message.type, message);
    this.ws.send(JSON.stringify(message));
    return true;
  }

  onMessage(listener: MessageListener): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  private emitStatus(state: ConnectionState): void {
    this.statusListeners.forEach((listener) => listener(state));
  }
}

export const signalingService = new SignalingService();
