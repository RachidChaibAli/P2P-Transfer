import { create } from 'zustand';
import type { ConnectionState, ErrorCode, PairState } from '../types/signaling.types';
import type { AppTranslations } from '../i18n/translations';
import { signalingService } from '../services/signaling.service';
import { webrtcService } from '../services/webrtc.service';
import { useTransferStore } from './useTransferStore';
import { logger } from '../utils/logger';

/** Key into the `errors` translations. Stored instead of text so the UI language can change later. */
export type ConnectionErrorKey = keyof AppTranslations['errors'];

/** How long a `disconnected` WebRTC connection may take to recover before the pair is dropped. */
export const WEBRTC_DISCONNECT_GRACE_MS = 6000;

const SERVER_ERROR_KEYS: Record<ErrorCode, ConnectionErrorKey> = {
  PEER_UNAVAILABLE: 'peerUnavailable',
  INVALID_STATE: 'invalidState',
  NOT_PAIRED: 'notPaired',
  INVALID_MESSAGE: 'invalidMessage',
};

interface ConnectionStore {
  connectionState: ConnectionState;
  pairState: PairState;
  sessionId: string | null;
  displayName: string | null;
  peerId: string | null;
  peerDisplayName: string | null;
  incomingRequest: { fromSessionId: string; fromDisplayName: string } | null;
  error: ConnectionErrorKey | null;
  webrtcState: RTCPeerConnectionState;

  // Actions
  init: () => () => void;
  requestPair: (target: string) => void;
  cancelRequest: () => void;
  acceptPair: () => void;
  rejectPair: () => void;
  leavePair: () => void;
  clearError: () => void;
}

const UNPAIRED_STATE = {
  pairState: 'idle',
  peerId: null,
  peerDisplayName: null,
  incomingRequest: null,
  webrtcState: 'new',
} as const satisfies Partial<ConnectionStore>;

export const useConnectionStore = create<ConnectionStore>((set, get) => {
  /** Tears down WebRTC, fails active transfers (keeping the history) and returns to idle, optionally showing an error. */
  const dropPair = (error: ConnectionErrorKey | null) => {
    webrtcService.close();
    useTransferStore.getState().resetSessionTransfers(false);
    set({ ...UNPAIRED_STATE, error });
  };

  return {
    connectionState: 'disconnected',
    pairState: 'idle',
    sessionId: null,
    displayName: null,
    peerId: null,
    peerDisplayName: null,
    incomingRequest: null,
    error: null,
    webrtcState: 'new',

    init: () => {
      let disconnectGraceTimer: number | null = null;
      // Distinguishes "never connected" (no direct route) from "connection lost".
      let webrtcEverConnected = false;

      const clearGraceTimer = () => {
        if (disconnectGraceTimer) {
          window.clearTimeout(disconnectGraceTimer);
          disconnectGraceTimer = null;
        }
      };

      /** Leaves the pair on the server too, for failures detected on this side. */
      const abandonPair = (error: ConnectionErrorKey) => {
        clearGraceTimer();
        if (get().pairState !== 'paired') return;
        signalingService.send({ type: 'leave_pair' });
        dropPair(error);
      };

      const unsubStatus = signalingService.onStatusChange((state) => {
        set({ connectionState: state });
        if (state === 'disconnected') {
          // The server drops our session with the socket; local pair state is stale.
          clearGraceTimer();
          dropPair(null);
          set({ sessionId: null, displayName: null });
        }
      });

      const unsubMsg = signalingService.onMessage((msg) => {
        switch (msg.type) {
          case 'welcome':
            set({ sessionId: msg.sessionId, displayName: msg.displayName });
            break;

          case 'incoming_request':
            set({
              pairState: 'incoming_request',
              incomingRequest: {
                fromSessionId: msg.fromSessionId,
                fromDisplayName: msg.fromDisplayName,
              },
            });
            break;

          case 'pair_accepted':
            webrtcEverConnected = false;
            set({
              pairState: 'paired',
              peerId: msg.peerId,
              peerDisplayName: msg.peerDisplayName,
              incomingRequest: null,
              error: null,
              webrtcState: 'new',
            });
            webrtcService.startPair(msg.initiator).catch(() => {
              // Already reported through webrtcService.onError.
            });
            break;

          case 'pair_rejected': {
            // Requester: the target declined. Target: the requester cancelled or left.
            const wasRequester = get().pairState === 'outgoing_request';
            set({
              pairState: 'idle',
              incomingRequest: null,
              error: wasRequester ? 'peerDeclined' : 'requestCancelled',
            });
            break;
          }

          case 'peer_disconnected':
            clearGraceTimer();
            dropPair('peerDisconnected');
            break;

          case 'error': {
            logger.warn(`[Connection] Server error ${msg.code}: ${msg.message}`);
            const error = SERVER_ERROR_KEYS[msg.code] ?? 'genericError';
            const { pairState } = get();
            if (pairState === 'paired' && msg.code === 'NOT_PAIRED') {
              // The server no longer considers us paired: align with it.
              clearGraceTimer();
              dropPair(error);
            } else if (pairState === 'outgoing_request' || pairState === 'incoming_request') {
              // The request failed on the server, which reset our session to idle.
              set({ pairState: 'idle', incomingRequest: null, error });
            } else {
              set({ error });
            }
            break;
          }
        }
      });

      const unsubWebrtcError = webrtcService.onError(() => abandonPair('p2pFailed'));

      const unsubState = webrtcService.onStateChange((state) => {
        set({ webrtcState: state });

        if (state === 'connected') {
          webrtcEverConnected = true;
          clearGraceTimer();
          void webrtcService.getConnectionDiagnostics().then((diag) => {
            logger.info('[Connection] WebRTC connected:', diag?.icePair);
          });
        } else if (state === 'disconnected') {
          if (!disconnectGraceTimer) {
            logger.warn(`[Connection] WebRTC disconnected, waiting ${WEBRTC_DISCONNECT_GRACE_MS}ms for recovery`);
            disconnectGraceTimer = window.setTimeout(() => {
              disconnectGraceTimer = null;
              logger.error('[Connection] WebRTC did not recover, leaving the pair');
              abandonPair('connectionLost');
            }, WEBRTC_DISCONNECT_GRACE_MS);
          }
        } else if (state === 'failed') {
          logger.error('[Connection] WebRTC connection failed');
          abandonPair(webrtcEverConnected ? 'connectionLost' : 'p2pFailed');
        }
      });

      signalingService.connect();

      return () => {
        clearGraceTimer();
        unsubStatus();
        unsubMsg();
        unsubWebrtcError();
        unsubState();
      };
    },

    requestPair: (target: string) => {
      const trimmed = target.trim();
      if (!trimmed) return;
      if (!signalingService.send({ type: 'request_pair', target: trimmed })) {
        set({ error: 'signalingOffline' });
        return;
      }
      set({ pairState: 'outgoing_request', error: null });
    },

    cancelRequest: () => {
      if (get().pairState !== 'outgoing_request') return;
      // leave_pair cancels a pending request; the server notifies the target.
      signalingService.send({ type: 'leave_pair' });
      set({ pairState: 'idle' });
    },

    acceptPair: () => {
      const { incomingRequest } = get();
      if (!incomingRequest) return;
      if (!signalingService.send({ type: 'accept_pair', fromSessionId: incomingRequest.fromSessionId })) {
        set({ pairState: 'idle', incomingRequest: null, error: 'signalingOffline' });
      }
    },

    rejectPair: () => {
      const { incomingRequest } = get();
      if (!incomingRequest) return;
      // If the socket is down the server has already dropped the request.
      signalingService.send({ type: 'reject_pair', fromSessionId: incomingRequest.fromSessionId });
      set({ incomingRequest: null, pairState: 'idle' });
    },

    leavePair: () => {
      signalingService.send({ type: 'leave_pair' });
      dropPair(null);
    },

    clearError: () => set({ error: null }),
  };
});
