# ALLXCHAT — Remaining Issues

## BLOCKED (external credentials required)
1. **Group voice/video calls** — needs an SFU (LiveKit). Provide `LIVEKIT_URL`/`LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET` (server env) and the token-function + room UI will be implemented and tested with ≥3 participants. No mesh fallback, no fake UI.
2. **Background push sending** — needs a sender: Firebase service account in a Netlify function (or Cloud Functions RTDB trigger, Blaze) + `VAPID_PRIVATE_KEY`. Client subscription storage is fixed; delivery is not wired.
3. **TURN relay** — provider + `TURN_URL/TURN_USERNAME/TURN_CREDENTIAL` server envs. Function is ready; STUN-only until configured (restrictive NATs may fail/one-way).

## PARTIAL (implemented, needs real-device confirmation)
4. **Real microphone/camera media** — verified end-to-end with fake devices in sandbox Chromium (browser denied real mic). Owner check: one voice + one video call between two phones on different networks.
5. **Voice-note recording** — sandbox mic denial blocked live recording; MIME-param fix + teardown are unit/code verified.
6. **Busy state + camera-switch click** — implemented and unit-tested; not clicked live (needs 3rd account / second camera).
7. **PWA install** — manifest/SW complete; confirm install prompt on a real Android/iOS device.

## OPEN (known limitations)
8. Client-clock timestamps — skewed sender clocks can skew ordering/unread edges. Server timestamps would require query changes.
9. Clear-chat deletes shared history for all participants (schema-level; per-user visibility is the fix).
10. ~~Presence ghosts after crash~~ FIXED (RTDB `onDisconnect` offline handlers for presence + users doc; typing nodes too).
11. People search scans `users/` (fine at small scale; needs an index/search service at scale).
12. RTDB rules have static invariant checks only — no emulator test suite.
13. ~~Audio-device selection missing~~ FIXED (CallModal mic picker via `enumerateDevices` + mid-call track replacement).
14. ~~`main` polluted~~ FIXED (promoted; AARUESP/AUTAI zips + inspect2.ps1 removed from tree; blobs remain in history — purge needs filter-repo + force-push, not done by default).
15. WhatsApp bridge local session depends on upstream `whatsapp-web.js` compatibility; sidecar is hardened but undeployed by design.

16. WebMCP tools are read/navigate/summarize only — a send-message tool needs consequential-confirmation design (deliberately deferred).
