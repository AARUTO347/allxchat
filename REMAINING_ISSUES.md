# ALLXCHAT — Remaining Issues

## BLOCKED (external credentials required)
1. **Group voice/video calls** — needs an SFU (LiveKit). Code is fully wired (token fn + room UI, env-gated); provide `LIVEKIT_URL`/`LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET` (server) + `VITE_LIVEKIT_URL` (build). No mesh fallback, no fake UI.
2. **Background push sending** — sender built + scheduled (every 2 min) + VAPID pair generated + dedicated bot account created and env-wired (`PUSH_BOT_*` set; sender verified live HTTP 200 `{sent, pruned}`); clients enqueue `pushJobs/{cid}` on every send and the sender drains them. Remaining caveat: fan-out covers bot-visible jobs/conversations; full all-user fan-out still benefits from a rules-granted service reader (Cloud Functions/Blaze) at scale.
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
14. ~~`main` polluted~~ FIXED + PURGED (promoted; zips/inspect2 removed from tree; history rewritten with git-filter-repo — pack 26.5 MB → 2.1 MB, zero zip/exe/animdustry objects reachable from any branch; backup branch deleted after verification).
15. WhatsApp bridge local session depends on upstream `whatsapp-web.js` compatibility; sidecar is hardened but undeployed by design.

16. WebMCP tools are read/navigate/summarize only — a send-message tool needs consequential-confirmation design (deliberately deferred).
