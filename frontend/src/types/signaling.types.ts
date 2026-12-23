// Signaling message types. Keep in sync with backend/src/backend/schemas.py.

export type ServerMessageType =
  | 'welcome'
  | 'incoming_request'
  | 'pair_accepted'
  | 'pair_rejected'
  | 'signal'
  | 'peer_disconnected'
  | 'error';

export type SignalType = 'offer' | 'answer' | 'ice-candidate';

/** A signal's payload type depends on its signalType. */
export type SignalBody =
  | { signalType: 'offer' | 'answer'; payload: RTCSessionDescriptionInit }
  | { signalType: 'ice-candidate'; payload: RTCIceCandidateInit };

export type ErrorCode = 'PEER_UNAVAILABLE' | 'INVALID_STATE' | 'NOT_PAIRED' | 'INVALID_MESSAGE';

export interface WelcomeServerMessage {
  type: 'welcome';
  sessionId: string;
  displayName: string;
}

export interface IncomingRequestServerMessage {
  type: 'incoming_request';
  fromSessionId: string;
  fromDisplayName: string;
}

export interface PairAcceptedServerMessage {
  type: 'pair_accepted';
  peerId: string;
  peerDisplayName: string;
  initiator: boolean;
}

export interface PairRejectedServerMessage {
  type: 'pair_rejected';
  fromSessionId: string;
  message: string;
}

export type SignalServerMessage = {
  type: 'signal';
  fromSessionId: string;
} & SignalBody;

export interface PeerDisconnectedServerMessage {
  type: 'peer_disconnected';
  message: string;
}

export interface ErrorServerMessage {
  type: 'error';
  code: ErrorCode;
  message: string;
}

export type ServerMessage =
  | WelcomeServerMessage
  | IncomingRequestServerMessage
  | PairAcceptedServerMessage
  | PairRejectedServerMessage
  | SignalServerMessage
  | PeerDisconnectedServerMessage
  | ErrorServerMessage;

// Client to Server Messages
export interface RequestPairClientMessage {
  type: 'request_pair';
  target: string;
}

export interface AcceptPairClientMessage {
  type: 'accept_pair';
  fromSessionId: string;
}

export interface RejectPairClientMessage {
  type: 'reject_pair';
  fromSessionId: string;
}

export type SignalClientMessage = {
  type: 'signal';
} & SignalBody;

export interface LeavePairClientMessage {
  type: 'leave_pair';
}

export type ClientMessage =
  | RequestPairClientMessage
  | AcceptPairClientMessage
  | RejectPairClientMessage
  | SignalClientMessage
  | LeavePairClientMessage;

export type ConnectionState = 'disconnected' | 'connecting' | 'connected';
export type PairState = 'idle' | 'outgoing_request' | 'incoming_request' | 'paired';
