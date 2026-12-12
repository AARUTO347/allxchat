# ALLXCHAT — WebRTC Setup

1:1 voice/video is native WebRTC with RTDB signaling (`calls/{cid}/{callId}` + `incomingCalls/{uid}` mirror). Full design: WEBRTC_ARCHITECTURE.md.

## Works out of the box (STUN-only)
Google STUN servers are built in. Calls connect on unrestricted networks and same-machine/different-browser tests. **STUN-only cannot guarantee connectivity** across symmetric NATs / strict firewalls — media may be one-way or fail there.

## Enabling TURN (recommended for production)
1. Provision a TURN server (coturn, or a metered TURN provider). Prefer **short-lived HMAC credentials** (coturn `use-auth-secret`) if internet-exposed.
2. Set **server-only** env vars on Netlify (never `VITE_*`, never commit):
   - `TURN_URL` — comma-separated, e.g. `turns:turn.example.com:5349?transport=tcp,stun:turn.example.com:3478`
   - `TURN_USERNAME`, `TURN_CREDENTIAL`
3. Redeploy Netlify functions. Clients fetch `/.netlify/functions/turn-credentials` with their Firebase ID token (STUN fallback on any failure; cached 10 min).

Verify: place a call between two devices on different networks; in DevTools `chrome://webrtc-internals` check `candidate-pair` type is `relay` when direct paths fail.

## Media permissions
WebRTC requires a secure context (HTTPS or localhost). Hosting sends `Permissions-Policy: camera=(self), microphone=(self), display-capture=(self)` (Firebase/Netlify/Vercel; GitHub Pages uses default-allow).

## Screen sharing
`getDisplayMedia` — Chrome/Edge/Firefox desktop; unavailable on most mobile browsers (button errors gracefully).

## Group calls — BLOCKED
Requires an SFU (LiveKit recommended). Steps when credentials exist: set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (server env) → implement `livekit-token` Netlify function (verify Firebase token + group membership, mint room JWT) → join room from group header. **Do not ship a mesh implementation or fake group UI.**
