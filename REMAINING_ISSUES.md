# ALLXCHAT — Remaining Issues

## BLOCKED (external credentials required)
1. **Group voice/video calls** — needs an SFU (LiveKit). Code is fully wired (token fn + room UI, env-gated); provide `LIVEKIT_URL`/`LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET` (server) + `VITE_LIVEKIT_URL` (build). No mesh fallback, no fake UI.
2. **Background push sending** — sender built + scheduled (every 2 min) + VAPID pair generated; needs a bot account (`PUSH_BOT_EMAIL`/`PUSH_BOT_PASSWORD`/`PUSH_BOT_UID` server envs) because RTDB rules deny cross-user reads. Clients enqueue `pushJobs/{cid}` on every send; sender drains them when creds exist. Until then: honest 501, in-app notifications only.
3. **TURN relay** — provider + `TURN_URL/TURN_USERNAME/TURN_CREDENTIAL` server envs. Function + client merge ready and probe-verified (401 unauthenticated; STUN-only until configured). Sandbox TURN test gathered host+srflx only (OpenRelay unreachable from sandbox egress) — restrictive NATs may still fail until a real TURN exists.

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
14. ~~`main` polluted~~ FIXED (promoted; AARUESP/AUTAI zips + inspect2.ps1 removed from tree; blobs remain in history ~3 MB + a 14 MB exe from an old animdustry commit — purge needs filter-repo + force-push on all branches, **not run** because it rewrites every commit hash; say the word if you want it).
15. WhatsApp bridge local session depends on upstream `whatsapp-web.js` compatibility; sidecar is hardened but undeployed by design.

16. WebMCP tools are read/navigate/summarize only — a send-message tool needs consequential-confirmation design (deliberately deferred).
