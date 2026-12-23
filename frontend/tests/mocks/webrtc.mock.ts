import { vi } from 'vitest';

export class MockRTCDataChannel extends EventTarget {
  binaryType = 'blob';
  bufferedAmount = 0;
  bufferedAmountLowThreshold = 0;
  id: number;
  label: string;
  ordered: boolean;
  protocol = '';
  readyState: RTCDataChannelState = 'connecting';

  onopen: ((this: RTCDataChannel, ev: Event) => any) | null = null;
  onclose: ((this: RTCDataChannel, ev: Event) => any) | null = null;
  onerror: ((this: RTCDataChannel, ev: Event) => any) | null = null;
  onmessage: ((this: RTCDataChannel, ev: MessageEvent) => any) | null = null;
  onbufferedamountlow: ((this: RTCDataChannel, ev: Event) => any) | null = null;

  constructor(label: string, options?: RTCDataChannelInit) {
    super();
    this.label = label;
    this.id = Math.floor(Math.random() * 1000);
    this.ordered = options?.ordered ?? true;
  }

  send = vi.fn((_data: string | ArrayBuffer | Blob | ArrayBufferView) => {
    if (this.readyState !== 'open') {
      throw new Error("Failed to execute 'send' on 'RTCDataChannel': RTCDataChannel.readyState is not 'open'");
    }
  });

  close = vi.fn(() => {
    this.readyState = 'closed';
    const ev = new Event('close');
    this.dispatchEvent(ev);
    this.onclose?.call(this as unknown as RTCDataChannel, ev);
  });

  // Helper to simulate remote opening
  simulateOpen(): void {
    this.readyState = 'open';
    const ev = new Event('open');
    this.dispatchEvent(ev);
    this.onopen?.call(this as unknown as RTCDataChannel, ev);
  }

  // Helper to simulate incoming messages
  simulateMessage(data: any): void {
    const ev = new MessageEvent('message', { data });
    this.dispatchEvent(ev);
    this.onmessage?.call(this as unknown as RTCDataChannel, ev);
  }

  // Helper to simulate backpressure drain
  simulateBufferedAmountLow(): void {
    const ev = new Event('bufferedamountlow');
    this.dispatchEvent(ev);
    this.onbufferedamountlow?.call(this as unknown as RTCDataChannel, ev);
  }

  // Helper to simulate channel error
  simulateError(error?: any): void {
    const ev = new CustomEvent('error', { detail: error });
    this.dispatchEvent(ev);
    this.onerror?.call(this as unknown as RTCDataChannel, ev);
  }
}

export class MockRTCPeerConnection extends EventTarget {
  connectionState: RTCPeerConnectionState = 'new';
  iceConnectionState: RTCIceConnectionState = 'new';
  signalingState: RTCSignalingState = 'stable';
  localDescription: RTCSessionDescription | null = null;
  remoteDescription: RTCSessionDescription | null = null;
  configuration: RTCConfiguration;

  sctp = {
    maxMessageSize: 65536,
  };

  onconnectionstatechange: ((this: RTCPeerConnection, ev: Event) => any) | null = null;
  oniceconnectionstatechange: ((this: RTCPeerConnection, ev: Event) => any) | null = null;
  onsignalingstatechange: ((this: RTCPeerConnection, ev: Event) => any) | null = null;
  onicecandidate: ((this: RTCPeerConnection, ev: RTCPeerConnectionIceEvent) => any) | null = null;
  ondatachannel: ((this: RTCPeerConnection, ev: RTCDataChannelEvent) => any) | null = null;

  createdChannels: MockRTCDataChannel[] = [];
  iceCandidatesAdded: RTCIceCandidateInit[] = [];

  constructor(configuration: RTCConfiguration = {}) {
    super();
    this.configuration = configuration;
  }

  createDataChannel = vi.fn((label: string, options?: RTCDataChannelInit): MockRTCDataChannel => {
    const channel = new MockRTCDataChannel(label, options);
    this.createdChannels.push(channel);
    return channel;
  });

  createOffer = vi.fn(async (): Promise<RTCSessionDescriptionInit> => {
    return { type: 'offer', sdp: 'mock-offer-sdp' };
  });

  createAnswer = vi.fn(async (): Promise<RTCSessionDescriptionInit> => {
    return { type: 'answer', sdp: 'mock-answer-sdp' };
  });

  setLocalDescription = vi.fn(async (desc?: RTCSessionDescriptionInit): Promise<void> => {
    this.localDescription = (desc || { type: 'offer', sdp: 'mock-sdp' }) as RTCSessionDescription;
  });

  setRemoteDescription = vi.fn(async (desc: RTCSessionDescriptionInit): Promise<void> => {
    this.remoteDescription = desc as RTCSessionDescription;
  });

  addIceCandidate = vi.fn(async (candidate: RTCIceCandidateInit): Promise<void> => {
    this.iceCandidatesAdded.push(candidate);
  });

  getStats = vi.fn(async (): Promise<Map<string, any>> => {
    const stats = new Map<string, any>();
    stats.set('candidate-pair-1', {
      type: 'candidate-pair',
      nominated: true,
      selected: true,
      state: 'succeeded',
      localCandidateId: 'local-1',
      remoteCandidateId: 'remote-1',
    });
    stats.set('local-1', {
      id: 'local-1',
      type: 'local-candidate',
      candidateType: 'srflx',
    });
    stats.set('remote-1', {
      id: 'remote-1',
      type: 'remote-candidate',
      candidateType: 'srflx',
    });
    return stats;
  });

  close = vi.fn(() => {
    this.connectionState = 'closed';
  });

  // Helper to trigger remote incoming DataChannel
  simulateRemoteDataChannel(channel: MockRTCDataChannel): void {
    const ev = new Event('datachannel') as unknown as RTCDataChannelEvent;
    Object.defineProperty(ev, 'channel', { value: channel });
    this.dispatchEvent(ev);
    this.ondatachannel?.call(this as unknown as RTCPeerConnection, ev);
  }

  // Helper to simulate connection state change
  simulateConnectionState(state: RTCPeerConnectionState): void {
    this.connectionState = state;
    const ev = new Event('connectionstatechange');
    this.dispatchEvent(ev);
    this.onconnectionstatechange?.call(this as unknown as RTCPeerConnection, ev);
  }
}
