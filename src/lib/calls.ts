// WebRTC voice/video calling via Firebase RTDB signaling.
// Peer-to-peer media between browsers. ICE servers come from the
// turn-credentials Netlify function (STUN always; TURN only when the server
// has TURN_URL/TURN_USERNAME/TURN_CREDENTIAL configured) — no TURN secrets
// ever ship in the client bundle.

import { get, onChildAdded, onValue, ref, remove, set, update, type Database } from 'firebase/database';
import { getAuthInstance, getRtdb } from './firebase';
import { currentUserId } from './chatApi';

export type CallType = 'voice' | 'video';
export type CallStatus = 'ringing' | 'accepted' | 'rejected' | 'busy' | 'cancelled' | 'ended' | 'missed';
export type ConnectionPhase =
  | 'ringing'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'failed'
  | 'closed';

export interface CallDoc {
  callerId: string;
  calleeId: string;
  type: CallType;
  status: CallStatus;
  offer: string | null;
  answer: string | null;
  createdAt: string;
}

export interface CallHandle {
  callId: string;
  conversationId: string;
  peerConnection: RTCPeerConnection;
  localStream: MediaStream;
  remoteStream: MediaStream;
  type: CallType;
  isCaller: boolean;
  facingMode: 'user' | 'environment';
  screenStream: MediaStream | null;
}

export interface IncomingCallEntry {
  conversationId: string;
  callerId: string;
  type: CallType;
  createdAt: string;
}

export interface CallOptions {
  onConnectionState?: (phase: ConnectionPhase) => void;
  audioDeviceId?: string;
  videoDeviceId?: string;
}

export interface MediaDeviceOption {
  deviceId: string;
  label: string;
  kind: MediaDeviceKind;
}

export async function listAudioInputDevices(): Promise<MediaDeviceOption[]> {
  try {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    let n = 0;
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d) => ({
        deviceId: d.deviceId,
        label: d.label || `Microphone ${++n}`,
        kind: d.kind,
      }));
  } catch {
    return [];
  }
}

function buildConstraints(
  type: CallType,
  opts?: CallOptions,
): MediaStreamConstraints {
  const audio: MediaTrackConstraints | boolean = opts?.audioDeviceId
    ? { deviceId: { exact: opts.audioDeviceId } }
    : true;
  if (type !== 'video') return { audio, video: false };
  const video: MediaTrackConstraints = opts?.videoDeviceId
    ? { deviceId: { exact: opts.videoDeviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
    : { width: 640, height: 480, facingMode: 'user' };
  return { audio, video };
}

async function getMediaWithFallback(type: CallType, opts?: CallOptions): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia(buildConstraints(type, opts));
  } catch (err) {
    const name = (err as { name?: string })?.name;
    // Stale/unplugged device selection: retry with defaults instead of failing.
    if (name === 'OverconstrainedError' && (opts?.audioDeviceId || opts?.videoDeviceId)) {
      return navigator.mediaDevices.getUserMedia(buildConstraints(type));
    }
    throw err;
  }
}

// Replace the outgoing microphone track mid-call (device picker).
export async function switchAudioDevice(handle: CallHandle, deviceId: string): Promise<void> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { deviceId: { exact: deviceId } },
    video: false,
  });
  const track = stream.getAudioTracks()[0];
  if (!track) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error('No audio track was captured.');
  }
  const sender = handle.peerConnection.getSenders().find((s) => s.track?.kind === 'audio');
  if (!sender) {
    throw new Error('No outgoing audio track to replace.');
  }
  await sender.replaceTrack(track);
  handle.localStream.getAudioTracks().forEach((t) => {
    if (t !== track) {
      try {
        handle.localStream.removeTrack(t);
      } catch {
        // ignore
      }
      try {
        t.stop();
      } catch {
        // ignore
      }
    }
  });
  if (!handle.localStream.getAudioTracks().includes(track)) {
    handle.localStream.addTrack(track);
  }
}

const FALLBACK_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

const TURN_URLS = [
  '/.netlify/functions/turn-credentials',
  'https://allxchat.netlify.app/.netlify/functions/turn-credentials',
];

let iceCache: { at: number; servers: RTCIceServer[] } | null = null;
let icePromise: Promise<RTCIceServer[]> | null = null;

async function fetchIceServers(): Promise<RTCIceServer[]> {
  if (iceCache && Date.now() - iceCache.at < 10 * 60 * 1000) return iceCache.servers;
  if (icePromise) return icePromise;
  icePromise = (async () => {
    try {
      const user = getAuthInstance().currentUser;
      if (!user) return FALLBACK_ICE_SERVERS;
      const idToken = await user.getIdToken();
      for (const url of TURN_URLS) {
        try {
          const controller = new AbortController();
          const timer = window.setTimeout(() => controller.abort(), 3000);
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
            signal: controller.signal,
          });
          window.clearTimeout(timer);
          if (!res.ok) continue;
          const data = (await res.json()) as { iceServers?: RTCIceServer[] };
          if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
            iceCache = { at: Date.now(), servers: data.iceServers };
            return data.iceServers;
          }
        } catch {
          // try next URL / fall back to STUN
        }
      }
    } catch {
      // fall through to STUN
    }
    return FALLBACK_ICE_SERVERS;
  })();
  try {
    return await icePromise;
  } finally {
    icePromise = null;
  }
}

export function nextFacingMode(mode: 'user' | 'environment'): 'user' | 'environment' {
  return mode === 'user' ? 'environment' : 'user';
}

export function isTerminalCallStatus(status: string | null | undefined): boolean {
  return (
    status === 'rejected' ||
    status === 'busy' ||
    status === 'cancelled' ||
    status === 'ended' ||
    status === 'missed'
  );
}

export function mapConnectionPhase(
  connectionState: RTCPeerConnectionState,
  iceConnectionState: RTCIceConnectionState,
): ConnectionPhase {
  if (connectionState === 'connected') return 'connected';
  if (connectionState === 'failed' || iceConnectionState === 'failed') return 'failed';
  if (connectionState === 'disconnected' || iceConnectionState === 'disconnected') return 'reconnecting';
  if (connectionState === 'closed') return 'closed';
  return 'connecting';
}

export function mediaPermissionMessage(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'Camera/microphone permission denied. Check your browser settings.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera or microphone device found.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Camera/microphone is busy or in use by another app.';
  }
  if (name === 'OverconstrainedError') {
    return 'No usable camera/microphone matches the requested settings.';
  }
  return 'Unable to start the call. Check camera/microphone access and try again.';
}

// ICE candidate queue for handling candidates that arrive before remote description
export interface IceQueue {
  candidates: RTCIceCandidateInit[];
  remoteSet: boolean;
}

export function createIceQueue(): IceQueue {
  return { candidates: [], remoteSet: false };
}

export async function drainIceQueue(pc: RTCPeerConnection, queue: IceQueue): Promise<void> {
  queue.remoteSet = true;
  for (const candidate of queue.candidates) {
    try {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // ignore duplicate/invalid candidates
    }
  }
  queue.candidates = [];
}

function wireConnectionCallbacks(
  pc: RTCPeerConnection,
  opts: CallOptions | undefined,
  onIceFailed: () => void,
): void {
  pc.onconnectionstatechange = () => {
    opts?.onConnectionState?.(mapConnectionPhase(pc.connectionState, pc.iceConnectionState));
  };
  pc.oniceconnectionstatechange = () => {
    const phase = mapConnectionPhase(pc.connectionState, pc.iceConnectionState);
    opts?.onConnectionState?.(phase);
    if (pc.iceConnectionState === 'failed') {
      onIceFailed();
    }
  };
}

async function renegotiate(
  db: Database,
  conversationId: string,
  callId: string,
  pc: RTCPeerConnection,
): Promise<void> {
  if (pc.signalingState !== 'stable') return;
  pc.restartIce();
  const offer = await pc.createOffer({ iceRestart: true });
  await pc.setLocalDescription(offer);
  await update(ref(db, `calls/${conversationId}/${callId}`), {
    offer: JSON.stringify(pc.localDescription ?? offer),
  });
}

async function createAndSendOffer(
  db: Database,
  conversationId: string,
  callId: string,
  pc: RTCPeerConnection,
): Promise<void> {
  if (pc.signalingState !== 'stable') return;
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await update(ref(db, `calls/${conversationId}/${callId}`), {
    offer: JSON.stringify(pc.localDescription ?? offer),
  });
}

// Handles remote renegotiation offers (ICE restart, screen-share addTrack)
// when this side is in 'stable' signaling state. Self-echoes are ignored by
// comparing SDP with the local description.
function listenForRemoteOffers(
  db: Database,
  conversationId: string,
  callId: string,
  pc: RTCPeerConnection,
  iceQueue: IceQueue,
): () => void {
  let lastOffer: string | null = null;
  return onValue(ref(db, `calls/${conversationId}/${callId}/offer`), async (snap) => {
    const raw = snap.val() as string | null;
    if (!raw || raw === lastOffer) return;
    lastOffer = raw;
    if (pc.signalingState !== 'stable') return;
    try {
      const parsed = JSON.parse(raw) as RTCSessionDescriptionInit;
      if (pc.localDescription?.type === 'offer' && pc.localDescription.sdp === parsed.sdp) {
        return; // our own offer echo
      }
      await pc.setRemoteDescription(new RTCSessionDescription(parsed));
      await drainIceQueue(pc, iceQueue);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await update(ref(db, `calls/${conversationId}/${callId}`), {
        answer: JSON.stringify(pc.localDescription ?? answer),
      });
    } catch {
      // ignore malformed / stale offers
    }
  });
}

function trackHandleExtras(handle: CallHandle): {
  screenSender: RTCRtpSender | null;
  screenMode: 'replaced' | 'added' | null;
  cameraTrack: MediaStreamTrack | null;
} {
  const h = handle as unknown as Record<string, unknown>;
  return {
    screenSender: (h._screenSender as RTCRtpSender | null) ?? null,
    screenMode: (h._screenMode as 'replaced' | 'added' | null) ?? null,
    cameraTrack: (h._cameraTrack as MediaStreamTrack | null) ?? null,
  };
}

// Create a new call (caller side)
export async function initiateCall(
  conversationId: string,
  calleeId: string,
  type: CallType,
  opts?: CallOptions,
): Promise<CallHandle> {
  const db = getRtdb();
  const callerId = currentUserId();
  const callId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const callRef = ref(db, `calls/${conversationId}/${callId}`);

  const localStream = await getMediaWithFallback(type, opts);
  const iceServers = await fetchIceServers();
  const pc = new RTCPeerConnection({ iceServers });
  localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

  const remoteStream = new MediaStream();
  pc.ontrack = (event) => {
    if (event.track) {
      remoteStream.addTrack(event.track);
    }
    if (event.streams && event.streams[0]) {
      event.streams[0].getTracks().forEach((track) => {
        if (!remoteStream.getTracks().find((t) => t.id === track.id)) {
          remoteStream.addTrack(track);
        }
      });
    }
  };

  const iceQueue = createIceQueue();

  // Assign ICE handler BEFORE creating the offer so no early candidates are lost.
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      const candidateRef = ref(
        db,
        `calls/${conversationId}/${callId}/iceCandidates/${callerId}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
      );
      set(candidateRef, JSON.stringify(event.candidate.toJSON())).catch(() => {});
    }
  };

  wireConnectionCallbacks(pc, opts, () => {
    void renegotiate(db, conversationId, callId, pc).catch(() => {});
  });

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);

  await set(callRef, {
    callerId,
    calleeId,
    type,
    status: 'ringing',
    offer: JSON.stringify(pc.localDescription ?? offer),
    answer: null,
    createdAt: new Date().toISOString(),
  });
  opts?.onConnectionState?.('ringing');

  // Global incoming-call mirror so the callee sees the call from any screen
  try {
    await set(ref(db, `incomingCalls/${calleeId}/${callId}`), {
      conversationId,
      callerId,
      type,
      createdAt: new Date().toISOString(),
    });
  } catch {
    // best-effort: per-conversation listener still covers the open chat
  }

  const answerUnsubscribe = onValue(ref(db, `calls/${conversationId}/${callId}/answer`), async (snap) => {
    if (snap.exists() && pc.signalingState === 'have-local-offer') {
      try {
        const answer = JSON.parse(snap.val() as string);
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        await drainIceQueue(pc, iceQueue);
      } catch (e) {
        console.error('Failed to set remote description:', e);
      }
    }
  });

  const iceUnsubscribe = onChildAdded(
    ref(db, `calls/${conversationId}/${callId}/iceCandidates/${calleeId}`),
    async (snap) => {
      try {
        const candidate = JSON.parse(snap.val() as string) as RTCIceCandidateInit;
        if (iceQueue.remoteSet) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } else {
          iceQueue.candidates.push(candidate);
        }
      } catch {
        // ignore duplicate/invalid candidates
      }
    },
  );

  const statusUnsubscribe = onValue(ref(db, `calls/${conversationId}/${callId}/status`), (snap) => {
    const status = snap.val() as CallStatus;
    if (isTerminalCallStatus(status)) {
      try {
        pc.close();
      } catch {
        // ignore
      }
      localStream.getTracks().forEach((t) => t.stop());
    }
  });

  const offerUnsubscribe = listenForRemoteOffers(db, conversationId, callId, pc, iceQueue);

  const callHandle: CallHandle = {
    callId,
    conversationId,
    peerConnection: pc,
    localStream,
    remoteStream,
    type,
    isCaller: true,
    facingMode: 'user',
    screenStream: null,
  };

  (callHandle as unknown as { _unsubs?: Array<() => void> })._unsubs = [
    answerUnsubscribe,
    iceUnsubscribe,
    statusUnsubscribe,
    offerUnsubscribe,
  ];
  (callHandle as unknown as { _iceQueue?: IceQueue })._iceQueue = iceQueue;

  return callHandle;
}

// Accept a call (callee side)
export async function acceptCall(
  conversationId: string,
  callId: string,
  type: CallType,
  opts?: CallOptions,
): Promise<CallHandle> {
  const db = getRtdb();
  const calleeId = currentUserId();
  const callRef = ref(db, `calls/${conversationId}/${callId}`);

  const snap = await get(callRef);
  if (!snap.exists()) throw new Error('Call no longer available.');
  const callData = snap.val() as CallDoc;
  if (callData.status !== 'ringing') throw new Error('This call has already ended.');

  const localStream = await getMediaWithFallback(type, opts);
  const iceServers = await fetchIceServers();
  const pc = new RTCPeerConnection({ iceServers });
  localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

  const remoteStream = new MediaStream();
  pc.ontrack = (event) => {
    if (event.track) {
      remoteStream.addTrack(event.track);
    }
    if (event.streams && event.streams[0]) {
      event.streams[0].getTracks().forEach((track) => {
        if (!remoteStream.getTracks().find((t) => t.id === track.id)) {
          remoteStream.addTrack(track);
        }
      });
    }
  };

  const iceQueue = createIceQueue();

  // Assign ICE handler immediately after pc creation (candidates begin after
  // setLocalDescription(answer), but never rely on late assignment).
  pc.onicecandidate = (event) => {
    if (event.candidate) {
      const candidateRef = ref(
        db,
        `calls/${conversationId}/${callId}/iceCandidates/${calleeId}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
      );
      set(candidateRef, JSON.stringify(event.candidate.toJSON())).catch(() => {});
    }
  };

  wireConnectionCallbacks(pc, opts, () => {
    void renegotiate(db, conversationId, callId, pc).catch(() => {});
  });

  const offer = JSON.parse(callData.offer as string) as RTCSessionDescriptionInit;
  await pc.setRemoteDescription(new RTCSessionDescription(offer));
  await drainIceQueue(pc, iceQueue);

  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);

  await update(callRef, {
    answer: JSON.stringify(pc.localDescription ?? answer),
    status: 'accepted',
  });
  opts?.onConnectionState?.('connecting');

  const iceUnsubscribe = onChildAdded(
    ref(db, `calls/${conversationId}/${callId}/iceCandidates/${callData.callerId}`),
    async (snap2) => {
      try {
        const candidate = JSON.parse(snap2.val() as string) as RTCIceCandidateInit;
        if (iceQueue.remoteSet) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } else {
          iceQueue.candidates.push(candidate);
        }
      } catch {
        // ignore duplicate/invalid candidates
      }
    },
  );

  const statusUnsubscribe = onValue(ref(db, `calls/${conversationId}/${callId}/status`), (snap2) => {
    const status = snap2.val() as CallStatus;
    if (isTerminalCallStatus(status)) {
      try {
        pc.close();
      } catch {
        // ignore
      }
      localStream.getTracks().forEach((t) => t.stop());
    }
  });

  const offerUnsubscribe = listenForRemoteOffers(db, conversationId, callId, pc, iceQueue);

  const callHandle: CallHandle = {
    callId,
    conversationId,
    peerConnection: pc,
    localStream,
    remoteStream,
    type,
    isCaller: false,
    facingMode: 'user',
    screenStream: null,
  };

  (callHandle as unknown as { _unsubs?: Array<() => void> })._unsubs = [
    iceUnsubscribe,
    statusUnsubscribe,
    offerUnsubscribe,
  ];
  (callHandle as unknown as { _iceQueue?: IceQueue })._iceQueue = iceQueue;

  return callHandle;
}

// Reject a call
export async function rejectCall(conversationId: string, callId: string): Promise<void> {
  const db = getRtdb();
  await update(ref(db, `calls/${conversationId}/${callId}`), { status: 'rejected' });
}

// End a call
export async function endCall(conversationId: string, callId: string): Promise<void> {
  const db = getRtdb();
  await update(ref(db, `calls/${conversationId}/${callId}`), { status: 'ended' });
}

// Set an arbitrary terminal status (cancel/missed/busy)
export async function setCallStatus(
  conversationId: string,
  callId: string,
  status: CallStatus,
): Promise<void> {
  const db = getRtdb();
  await update(ref(db, `calls/${conversationId}/${callId}`), { status });
}

// Start sharing the screen/window in an established call.
// Video calls: replaces the camera track. Voice calls: adds a video track
// and renegotiates. Stopping (including via browser chrome) restores camera.
export async function startScreenShare(handle: CallHandle): Promise<void> {
  if (handle.screenStream) return;
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Screen sharing is not supported on this browser.');
  }
  const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  const screenTrack = screen.getVideoTracks()[0];
  if (!screenTrack) {
    screen.getTracks().forEach((t) => t.stop());
    throw new Error('No screen video track was captured.');
  }

  const pc = handle.peerConnection;
  const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
  const extras = handle as unknown as Record<string, unknown>;

  if (sender) {
    extras._cameraTrack = sender.track;
    extras._screenMode = 'replaced';
    await sender.replaceTrack(screenTrack);
  } else {
    const newSender = pc.addTrack(screenTrack, screen);
    extras._screenSender = newSender;
    extras._screenMode = 'added';
    await createAndSendOffer(getRtdb(), handle.conversationId, handle.callId, pc);
  }

  handle.screenStream = screen;
  screenTrack.onended = () => {
    void stopScreenShare(handle).catch(() => {});
  };
}

export async function stopScreenShare(handle: CallHandle): Promise<void> {
  const screen = handle.screenStream;
  if (!screen) return;
  handle.screenStream = null;
  screen.getTracks().forEach((t) => {
    t.onended = null;
    try {
      t.stop();
    } catch {
      // ignore
    }
  });

  const pc = handle.peerConnection;
  if (pc.signalingState === 'closed') return;
  const { screenSender, screenMode, cameraTrack } = trackHandleExtras(handle);
  try {
    if (screenMode === 'replaced') {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && cameraTrack && cameraTrack.readyState === 'live') {
        await sender.replaceTrack(cameraTrack);
      }
    } else if (screenMode === 'added' && screenSender) {
      await screenSender.replaceTrack(null);
      try {
        pc.removeTrack(screenSender);
      } catch {
        // ignore
      }
      await createAndSendOffer(getRtdb(), handle.conversationId, handle.callId, pc);
    }
  } catch {
    // ignore — call is ending or renegotiating
  }
  const extras = handle as unknown as Record<string, unknown>;
  extras._screenSender = null;
  extras._screenMode = null;
  extras._cameraTrack = null;
}

// Switch between front ('user') and rear ('environment') cameras.
export async function switchCamera(handle: CallHandle): Promise<'user' | 'environment'> {
  const next = nextFacingMode(handle.facingMode);
  if (handle.screenStream) {
    await stopScreenShare(handle);
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: next, width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  const track = stream.getVideoTracks()[0];
  if (!track) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error('No camera track was captured.');
  }

  const pc = handle.peerConnection;
  const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
  if (sender) {
    await sender.replaceTrack(track);
  } else {
    handle.localStream.addTrack(track);
    await createAndSendOffer(getRtdb(), handle.conversationId, handle.callId, pc);
  }

  handle.localStream.getVideoTracks().forEach((t) => {
    if (t !== track) {
      try {
        handle.localStream.removeTrack(t);
      } catch {
        // ignore
      }
      try {
        t.stop();
      } catch {
        // ignore
      }
    }
  });
  if (!handle.localStream.getTracks().includes(track)) {
    handle.localStream.addTrack(track);
  }
  stream.getTracks().forEach((t) => {
    if (t !== track) t.stop();
  });
  handle.facingMode = next;
  return next;
}

// Cleanup resources
export function cleanup(callHandle: CallHandle): void {
  try {
    callHandle.screenStream?.getTracks().forEach((t) => t.stop());
  } catch {
    // ignore
  }
  try {
    callHandle.localStream.getTracks().forEach((t) => t.stop());
  } catch {
    /* ignore */
  }
  try {
    callHandle.peerConnection.close();
  } catch {
    /* ignore */
  }
  const unsubs = (callHandle as unknown as { _unsubs?: Array<() => void> })._unsubs;
  unsubs?.forEach((u) => {
    try {
      u();
    } catch {
      /* ignore */
    }
  });
}

// Listen for incoming calls in a conversation
export function onIncomingCall(
  conversationId: string,
  currentUserId: string,
  callback: (callId: string, callData: CallDoc) => void,
): () => void {
  const db = getRtdb();
  const callsRef = ref(db, `calls/${conversationId}`);
  return onValue(callsRef, (snapshot) => {
    if (!snapshot.exists()) return;
    const calls = snapshot.val() as Record<string, CallDoc>;
    for (const [callId, data] of Object.entries(calls)) {
      if (data.calleeId === currentUserId && data.status === 'ringing') {
        callback(callId, data);
        break;
      }
    }
  });
}

// Remove call data after it ends (including incoming-call mirrors)
export async function removeCall(conversationId: string, callId: string): Promise<void> {
  const db = getRtdb();
  try {
    const snap = await get(ref(db, `calls/${conversationId}/${callId}`));
    if (snap.exists()) {
      const data = snap.val() as CallDoc;
      const mirrors: Array<Promise<unknown>> = [];
      if (data.calleeId) mirrors.push(remove(ref(db, `incomingCalls/${data.calleeId}/${callId}`)).catch(() => {}));
      if (data.callerId) mirrors.push(remove(ref(db, `incomingCalls/${data.callerId}/${callId}`)).catch(() => {}));
      await Promise.allSettled(mirrors);
    }
  } catch {
    // best-effort mirror cleanup
  }
  await remove(ref(db, `calls/${conversationId}/${callId}`));
}
