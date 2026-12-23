import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useConnectionStore } from '../src/stores/useConnectionStore';
import { signalingService } from '../src/services/signaling.service';
import { webrtcService } from '../src/services/webrtc.service';
import { useTransferStore } from '../src/stores/useTransferStore';
import type { TransferProgress } from '../src/types/transfer.types';
import type { ServerMessage } from '../src/types/signaling.types';

type Listener<T> = (value: T) => void;

function emitServerMessage(msg: ServerMessage): void {
  for (const listener of (signalingService as unknown as { messageListeners: Set<Listener<ServerMessage>> }).messageListeners) {
    listener(msg);
  }
}

function emitWebrtcState(state: RTCPeerConnectionState): void {
  for (const listener of (webrtcService as unknown as { stateListeners: Set<Listener<RTCPeerConnectionState>> }).stateListeners) {
    listener(state);
  }
}

function emitWebrtcError(error: Error): void {
  for (const listener of (webrtcService as unknown as { errorListeners: Set<Listener<Error>> }).errorListeners) {
    listener(error);
  }
}

describe('ConnectionStore (FE-CON)', () => {
  let dispose: () => void;

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(signalingService, 'connect').mockImplementation(() => {});
    vi.spyOn(webrtcService, 'startPair').mockResolvedValue(undefined);
    vi.spyOn(webrtcService, 'close').mockImplementation(() => {});
    useConnectionStore.setState({
      connectionState: 'connected',
      pairState: 'idle',
      peerId: null,
      peerDisplayName: null,
      incomingRequest: null,
      error: null,
      webrtcState: 'new',
    });
    dispose = useConnectionStore.getState().init();
  });

  afterEach(() => {
    dispose();
  });

  it('FE-CON-01: requestPair with the socket down shows an error instead of waiting forever', () => {
    vi.spyOn(signalingService, 'send').mockReturnValue(false);

    useConnectionStore.getState().requestPair('Blue Mango#7741');

    const state = useConnectionStore.getState();
    expect(state.pairState).toBe('idle');
    expect(state.error).toBe('signalingOffline');
  });

  it('FE-CON-02: pair_rejected while an incoming request is shown closes it (requester cancelled)', () => {
    emitServerMessage({ type: 'incoming_request', fromSessionId: 'a', fromDisplayName: 'Red Strawberry#2233' });
    expect(useConnectionStore.getState().incomingRequest).not.toBeNull();

    emitServerMessage({ type: 'pair_rejected', fromSessionId: 'a', message: 'Pairing request was cancelled' });

    const state = useConnectionStore.getState();
    expect(state.incomingRequest).toBeNull();
    expect(state.pairState).toBe('idle');
    expect(state.error).toBe('requestCancelled');
  });

  it('FE-CON-03: pair_rejected for an outgoing request reports a decline', () => {
    vi.spyOn(signalingService, 'send').mockReturnValue(true);
    useConnectionStore.getState().requestPair('Blue Mango#7741');

    emitServerMessage({ type: 'pair_rejected', fromSessionId: 'b', message: 'Peer declined the connection request' });

    expect(useConnectionStore.getState().error).toBe('peerDeclined');
  });

  it('FE-CON-04: WebRTC failing before it ever connected leaves the pair with p2pFailed', () => {
    const sendSpy = vi.spyOn(signalingService, 'send').mockReturnValue(true);
    emitServerMessage({ type: 'pair_accepted', peerId: 'b', peerDisplayName: 'Blue Mango#7741', initiator: true });

    emitWebrtcState('failed');

    const state = useConnectionStore.getState();
    expect(sendSpy).toHaveBeenCalledWith({ type: 'leave_pair' });
    expect(state.pairState).toBe('idle');
    expect(state.error).toBe('p2pFailed');
  });

  it('FE-CON-05: WebRTC failing after it connected reports connectionLost', () => {
    vi.spyOn(signalingService, 'send').mockReturnValue(true);
    emitServerMessage({ type: 'pair_accepted', peerId: 'b', peerDisplayName: 'Blue Mango#7741', initiator: true });
    emitWebrtcState('connected');

    emitWebrtcState('failed');

    expect(useConnectionStore.getState().error).toBe('connectionLost');
  });

  function seedTransfers(): void {
    const base: TransferProgress = {
      fileId: 'done',
      offerId: 'o1',
      name: 'done.bin',
      totalBytes: 10,
      transferredBytes: 10,
      percent: 100,
      speedBytesPerSec: 0,
      etaSeconds: 0,
      status: 'completed',
      direction: 'upload',
    };
    useTransferStore.setState({
      transfers: {
        done: base,
        active: { ...base, fileId: 'active', name: 'active.bin', transferredBytes: 5, percent: 50, status: 'transferring' },
      },
    });
  }

  it.each([
    ['peer_disconnected', () => emitServerMessage({ type: 'peer_disconnected', message: 'Peer left' })],
    ['WebRTC failed', () => emitWebrtcState('failed')],
  ])('FE-CON-09: on %s active transfers are failed and finished ones are kept', (_label, endPair) => {
    vi.spyOn(signalingService, 'send').mockReturnValue(true);
    emitServerMessage({ type: 'pair_accepted', peerId: 'b', peerDisplayName: 'Blue Mango#7741', initiator: true });
    emitWebrtcState('connected');
    seedTransfers();

    endPair();

    const { transfers } = useTransferStore.getState();
    expect(useConnectionStore.getState().pairState).toBe('idle');
    expect(transfers.done.status).toBe('completed');
    expect(transfers.active.status).toBe('failed');
    useTransferStore.getState().resetSessionTransfers(true);
  });

  it('FE-CON-06: a signaling error from WebRTC setup leaves the pair and reaches UI state', () => {
    vi.spyOn(signalingService, 'send').mockReturnValue(true);
    emitServerMessage({ type: 'pair_accepted', peerId: 'b', peerDisplayName: 'Blue Mango#7741', initiator: false });

    emitWebrtcError(new Error('Invalid SDP'));

    const state = useConnectionStore.getState();
    expect(state.pairState).toBe('idle');
    expect(state.error).toBe('p2pFailed');
  });

  it('FE-CON-07: server error codes map to translation keys, not raw text', () => {
    vi.spyOn(signalingService, 'send').mockReturnValue(true);
    useConnectionStore.getState().requestPair('Nobody#0000');

    emitServerMessage({ type: 'error', code: 'PEER_UNAVAILABLE', message: 'Peer is offline, busy, or unavailable' });

    const state = useConnectionStore.getState();
    expect(state.pairState).toBe('idle');
    expect(state.error).toBe('peerUnavailable');
  });

  it('FE-CON-08: cancelRequest sends leave_pair and returns to idle', () => {
    const sendSpy = vi.spyOn(signalingService, 'send').mockReturnValue(true);
    useConnectionStore.getState().requestPair('Blue Mango#7741');

    useConnectionStore.getState().cancelRequest();

    expect(sendSpy).toHaveBeenLastCalledWith({ type: 'leave_pair' });
    expect(useConnectionStore.getState().pairState).toBe('idle');
  });
});
