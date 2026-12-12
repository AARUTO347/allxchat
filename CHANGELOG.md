# ALLXCHAT — Changelog

## v2.0 (2026-12-13) — verification & hardening pass
- Formatted prompt claims re-verified branch-by-branch (`main` snapshot vs deployed `security/allxchat-hardening`); superseded findings not re-applied.
- `public/sw.js`: silent/empty pushes now always show a notification (userVisibleOnly compliance).
- Hosting headers: `Cache-Control: no-cache` for `/index.html` (Firebase + Netlify).
- Docs: REPAIR_PLAN, FINAL_AUDIT_REPORT, WEBRTC_SETUP, FIREBASE_SETUP, REMAINING_ISSUES; tracker/test-report status refresh.
- Decisions (user-confirmed): keep Firebase public-config fallback; keep Backblaze B2 media (no Firebase Storage migration); keep Groq proxy-only flag; group calls BLOCKED pending SFU credentials.

## Post-v2.0 (2026-12-13) — next-things pass
- **WebMCP**: agent tools via `navigator.modelContext` (signed-in gated, read/navigate/summarize only) — see `WEBMCP_SETUP.md`. `tools=(self)` Permissions-Policy.
- **Repo hygiene**: `main` promoted (fast-forward + removal commit for AARUESP/AUTAI zips and `inspect2.ps1`); `*.zip` gitignored; both branches at same tree.
- **Crash-safety**: RTDB `onDisconnect` cleanup for presence (self + users doc) and typing nodes.
- **Audio devices**: `enumerateDevices` picker in CallModal; `deviceId` constraints with Overconstrained fallback; mid-call `switchAudioDevice`.

## Prior (master-repair mission)
- WebRTC 1:1 voice/video: busy/missed/cancel, global incoming mirror, ICE-restart renegotiation, screen share, camera switch, connection phases, call logs.
- Media: B2 S3-presigned upload/download (≤50 MB), bucket CORS, signed-URL cache, blob downloads, in-app viewers.
- Realtime: snapshot-signature propagation (reactions/deletes/receipts), pagination merge, listener pruning.
- Auth: verification reload flow, username claim rollback, callback spent-code tolerance, `/ai` protection.
- Security: `(self)` media Permissions-Policy ×3 hosts, CSP RTDB transport hosts, Groq token auth, TURN credentials function (server env only), RTDB content-immutability guard, secret-scan allowlist, CI least-privilege.
- Push: hashed subscription keys, resync, sign-out unsubscribe. Background sending remains BLOCKED (no sender credentials).
