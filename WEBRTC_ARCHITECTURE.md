# ALLXCHAT — WebRTC Architecture

1:1 voice/video calling is native WebRTC (`RTCPeerConnection`) with Firebase RTDB as the signaling transport. Media is peer-to-peer; no media server is involved. Group calling is **not** implemented (SFU required — see §7).

## 1. Signaling schema (RTDB)

```
calls/{conversationId}/{callId}
  callerId, calleeId, type: 'voice'|'video',
  status: 'ringing'|'accepted'|'rejected'|'busy'|'cancelled'|'ended'|'missed',
  offer:  JSON string (RTCSessionDescription),
  answer: JSON string | null,
  createdAt: ISO string,
  iceCandidates/{uid}/{ts_rand}: JSON string (RTCIceCandidateInit)

incomingCalls/{calleeUid}/{callId}        ← global mirror (any-screen ringing)
  { conversationId, callerId, type, createdAt }
```

- Caller creates the call node (`ringing`) and the callee mirror.
- Trickle ICE both ways via `onChildAdded` (no duplicate replay).
- Renegotiation (ICE restart, voice→screen-share) reuses the same `offer`/`answer` nodes: the side in `stable` state answers new offers; self-echoes are ignored by SDP comparison.
- Terminal states are written **before** node removal; `removeCall` clears mirrors for both participants.
- Rules (`database.rules.json`): read/write requires conversation membership; `iceCandidates/{uid}` only writable by that uid; `incomingCalls` writable by the callee-owner or by the caller (participant + `callerId == auth.uid`).

## 2. State machine

```
ringing ──accept──▶ accepted ──hangup──▶ ended
   ├─reject─▶ rejected        └─ICE fail─▶ (restartIce + renegotiate) ─▶ reconnecting/connected
   ├─busy───▶ busy            (callee already in a call)
   ├─cancel─▶ cancelled       (caller hangs up pre-answer)
   └─30s────▶ missed          (caller-side timeout; accepted clears it)
```

UI phases (`ConnectionPhase`, derived from `pc.connectionState` + `iceConnectionState` in `src/lib/calls.ts`): `ringing → connecting → connected`, with `reconnecting` on `disconnected` and `failed` on ICE failure. **The UI never shows "connected" or starts the duration timer until `connectionState === 'connected'`.**

## 3. Media

- `getUserMedia`: voice `{audio:true}`; video `{audio:true, video:{width:640,height:480,facingMode:'user'}}`.
- Camera switch (`switchCamera`): stops screen share if active, captures the opposite `facingMode`, `replaceTrack`s, updates `localStream`.
- Screen share (`startScreenShare`/`stopScreenShare`): `getDisplayMedia`; video calls replace the camera track, voice calls add a video track + renegotiate. Browser-chrome stop (`track.onended`) auto-restores the camera. End-call stops screen tracks (`cleanup`).
- Mute/camera-off toggle `track.enabled`. Cleanup stops **all** local + screen tracks, closes the PC, and unsubscribes every RTDB listener.
- Permission/device errors map to user-visible toasts (`mediaPermissionMessage`).

## 4. ICE / TURN

- Default: Google STUN (`stun.l.google.com:19302` ×3).
- TURN (optional): the client fetches `/.netlify/functions/turn-credentials` (fallback: absolute Netlify URL) with the Firebase ID token; the function returns `TURN_URL/TURN_USERNAME/TURN_CREDENTIAL` from **server env only**. No TURN secrets in the client bundle or `VITE_*` variables. Results are cached client-side for 10 minutes; any failure falls back to STUN-only.
- **STUN-only does not guarantee connectivity** across symmetric NATs / restrictive firewalls — one-way or failed media is possible until a TURN server is configured (server env on Netlify: `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`).
- ICE failure → `restartIce()` + fresh offer/answer exchange. Disconnect → `reconnecting` phase until recovery or failure.

## 5. Security

- Signaling requires Firebase Auth + conversation membership (rules). Call creation validates participant status in rules; client also checks `callerId/calleeId` from the authenticated user.
- Atomic-ish transitions: accept only from `ringing` (callee re-reads status); duplicate accept calls are guarded in `useCall` (`terminatingRef`, timer refs).
- TURN credentials are long-lived server config returned only to authenticated users (small-app trade-off; prefer short-lived coturn HMAC credentials if ever internet-exposed at scale).
- `Permissions-Policy: camera=(self), microphone=(self), display-capture=(self)` on Firebase/Netlify/Vercel (GitHub Pages cannot set headers — default-allow applies). Media requires a secure context (HTTPS or localhost).
- No call recording. No media stored; call-log chat messages contain only type + outcome/duration.

## 6. Known limitations

- Incoming calls surface globally **while the app is open** (mirror listener). A closed/killed PWA does not ring — background call wake-up needs Web Push sending (BLOCKED, no server sender configured; see TEST_REPORT.md).
- Participant must be in the app for media; tab-close ends the call via status listeners + mirror expiry (90 s stale-mirror sweep on the callee side).
- `enumerateDevices`/audio-device selection is not implemented (browser-default device used).
- Same-machine two-tab tests validate signaling/media flow but not carrier/symmetric-NAT behavior.

## 7. Group calls (SFU) — BLOCKED

Multiparty calling must **not** be a full mesh. Recommended: LiveKit (managed SFU) or self-hosted LiveKit/mediasoup.

Integration shape when credentials exist:
1. Server env: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (documented in `.env.example`).
2. New Netlify function `livekit-token`: verifies Firebase token + group membership, mints a short-lived room-scoped JWT.
3. Client joins the room from the group header; participant grid, screen share, host controls via LiveKit client SDK.
4. Rooms are created per group conversation on first join and expire with inactivity.

Until an SFU is configured and tested with ≥3 participants, group calling is **BLOCKED** and no group-call UI is shown.
