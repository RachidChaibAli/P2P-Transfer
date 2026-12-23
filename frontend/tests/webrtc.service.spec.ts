import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { MockRTCPeerConnection, MockRTCDataChannel } from './mocks/webrtc.mock';
import { WebRTCService } from '../src/services/webrtc.service';
import { signalingService } from '../src/services/signaling.service';

describe('WebRTCService State Machine & Channels (FE-RTC)', () => {
  let service: WebRTCService;
  let mockPc: MockRTCPeerConnection;

  beforeEach(() => {
    vi.restoreAllMocks();

    // Mock global RTCPeerConnection and RTCSessionDescription
    globalThis.RTCPeerConnection = vi.fn((config) => {
      mockPc = new MockRTCPeerConnection(config);
      return mockPc as unknown as RTCPeerConnection;
    }) as any;

    globalThis.RTCSessionDescription = vi.fn((init) => init) as any;
    globalThis.RTCIceCandidate = vi.fn((init) => init) as any;

    service = new WebRTCService();
  });

  afterEach(() => {
    service.close();
  });

  it('FE-RTC-01: Initiator creates both p2p-control and p2p-data channels and sends Offer', async () => {
    const sendSignalSpy = vi.spyOn(signalingService, 'send').mockImplementation(() => true);

    await service.startPair(true);

    expect(mockPc.createDataChannel).toHaveBeenCalledWith('p2p-control', { ordered: true });
    expect(mockPc.createDataChannel).toHaveBeenCalledWith('p2p-data', { ordered: true });
    expect(mockPc.createOffer).toHaveBeenCalled();
    expect(mockPc.setLocalDescription).toHaveBeenCalled();

    expect(sendSignalSpy).toHaveBeenCalledWith({
      type: 'signal',
      signalType: 'offer',
      payload: { type: 'offer', sdp: 'mock-offer-sdp' },
    });
  });

  it('FE-RTC-02: Receiver sets ondatachannel listener and handles incoming channels', async () => {
    await service.startPair(false);

    expect(mockPc.createDataChannel).not.toHaveBeenCalled();
    expect(mockPc.ondatachannel).toBeDefined();

    const controlChannel = new MockRTCDataChannel('p2p-control');
    const dataChannel = new MockRTCDataChannel('p2p-data');

    // Simulate incoming remote channels
    mockPc.simulateRemoteDataChannel(controlChannel);
    mockPc.simulateRemoteDataChannel(dataChannel);

    controlChannel.simulateOpen();
    dataChannel.simulateOpen();

    expect(service.isDataChannelReady()).toBe(true);
  });

  it('FE-RTC-03: Configuration strictly contains STUN servers and ZERO TURN servers', async () => {
    await service.startPair(true);

    const config = mockPc.configuration;
    expect(config.iceServers).toBeDefined();
    expect(config.iceServers!.length).toBeGreaterThan(0);

    for (const server of config.iceServers!) {
      const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
      for (const url of urls) {
        expect(url.toLowerCase()).not.toContain('turn:');
        expect(url.toLowerCase()).toContain('stun:');
      }
    }
  });

  it('FE-RTC-04 & FE-RTC-05: Remote ICE candidates are queued before remoteDescription and flushed after', async () => {
    await service.startPair(false);

    const candidate1 = { candidate: 'candidate:1 1 UDP ...', sdpMid: '0', sdpMLineIndex: 0 };
    const candidate2 = { candidate: 'candidate:2 1 UDP ...', sdpMid: '0', sdpMLineIndex: 0 };

    // Simulate ICE signals arriving while remoteDescription is not yet set
    (service as any).handleRemoteSignal({ signalType: 'ice-candidate', payload: candidate1 });
    (service as any).handleRemoteSignal({ signalType: 'ice-candidate', payload: candidate2 });

    expect(mockPc.iceCandidatesAdded.length).toBe(0);
    expect((service as any).pendingCandidates).toEqual([candidate1, candidate2]);

    // Now offer arrives
    await (service as any).handleRemoteSignal({ signalType: 'offer', payload: { type: 'offer', sdp: 'mock-sdp' } });

    // Both candidates must have been added
    expect(mockPc.addIceCandidate).toHaveBeenCalledTimes(2);
    expect((service as any).pendingCandidates.length).toBe(0);
  });

  it('FE-RTC-06 & FE-RTC-07: Fluid backpressure halts at high water mark (>512KB) and resumes on drain', async () => {
    await service.startPair(true);

    const dataChannel = mockPc.createdChannels.find((c) => c.label === 'p2p-data')!;
    dataChannel.simulateOpen();

    const dummyChunk = new ArrayBuffer(1024);

    // Below 512 KB: sendChunk should proceed immediately
    dataChannel.bufferedAmount = 100 * 1024;
    await service.sendChunk(dummyChunk);
    expect(dataChannel.send).toHaveBeenCalledTimes(1);

    // Above 512 KB: sendChunk should pause
    dataChannel.bufferedAmount = 600 * 1024;

    let sendFinished = false;
    const sendPromise = service.sendChunk(dummyChunk).then(() => {
      sendFinished = true;
    });

    // Give microtasks a cycle to verify it is paused
    await new Promise((r) => setTimeout(r, 10));
    expect(sendFinished).toBe(false);
    expect(dataChannel.send).toHaveBeenCalledTimes(1); // Not sent yet

    // Drain buffer below threshold
    dataChannel.bufferedAmount = 32 * 1024;
    dataChannel.simulateBufferedAmountLow();

    await sendPromise;
    expect(sendFinished).toBe(true);
    expect(dataChannel.send).toHaveBeenCalledTimes(2);
  });

  it('FE-RTC-08: Channel closure while waiting on backpressure throws immediately instead of deadlocking', async () => {
    await service.startPair(true);

    const dataChannel = mockPc.createdChannels.find((c) => c.label === 'p2p-data')!;
    dataChannel.simulateOpen();

    const dummyChunk = new ArrayBuffer(1024);

    // Saturate buffer
    dataChannel.bufferedAmount = 600 * 1024;

    const sendPromise = service.sendChunk(dummyChunk);

    // Channel closes abruptly while sendChunk is waiting
    dataChannel.close();

    await expect(sendPromise).rejects.toThrow('WebRTC data channel is not open');
  });

  it('FE-RTC-09: waitForBufferedAmountZero resolves when buffer drains or throws on timeout', async () => {
    await service.startPair(true);

    const dataChannel = mockPc.createdChannels.find((c) => c.label === 'p2p-data')!;
    dataChannel.simulateOpen();

    // Case 1: Immediately resolved if 0
    dataChannel.bufferedAmount = 0;
    await expect(service.waitForBufferedAmountZero(1000)).resolves.toBeUndefined();

    // Case 2: Resolves after drain
    dataChannel.bufferedAmount = 100 * 1024;
    const drainPromise = service.waitForBufferedAmountZero(1000);
    setTimeout(() => {
      dataChannel.bufferedAmount = 0;
    }, 60);
    await expect(drainPromise).resolves.toBeUndefined();

    // Case 3: Rejects on timeout if buffer never drains
    dataChannel.bufferedAmount = 200 * 1024;
    await expect(service.waitForBufferedAmountZero(100)).rejects.toThrow(
      'Timeout waiting for data channel buffer to drain'
    );
  });
});

