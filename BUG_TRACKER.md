# ALLXCHAT — Bug Tracker

Statuses: **FIXED** (implemented + verified by automated checks), **PARTIAL** (implemented, needs manual/browser verification), **BLOCKED** (external config required), **OPEN** (known, not addressed).

## Fixed in this mission

| ID | Severity | Bug | Status |
|---|---|---|---|
| K1 | Critical | Accepted calls killed at 30s by uncleared missed-timer | FIXED (code + typecheck/tests; needs live call to confirm) |
| K2 | Critical | Outgoing video rendered as voice (`callType` from null incomingCall) | FIXED |
| PP1 | Critical | Permissions-Policy `camera=(), microphone=()` blocked media on 3 hosts | FIXED (verify live headers after deploy) |
| N1 | Critical | Push subscription RTDB key invalid (raw endpoint URL) | FIXED (hashed keys; sending still BLOCKED) |
| V1 | High | `audio/webm;codecs=opus` voice notes rejected | FIXED (+ unit test) |
| R1 | High | Reactions/deletes/receipts didn't propagate realtime | FIXED (signature propagation) |
| R2 | High | Live bump destroyed loaded older pages | FIXED (merge) |
| R3 | High | Removed-conversation listeners leaked | FIXED (pruning) |
| A2 | High | Email verification dead end | FIXED (reload button + `?verified=1`) |
| A6/F2 | High | `/ai` unprotected; Groq proxies unauthenticated | FIXED (route guard + token auth + caps) |
| S1 | High | Non-sender content tampering via rules | FIXED (content-immutability guard) |
| K3 | High | Incoming calls only in open conversation | FIXED (global mirror; closed-app ringing still BLOCKED) |
| K4/K5/K15 | High | Hang-up race, zombie ringing, orphaned call nodes | FIXED (terminal-then-remove, mirror cleanup, stale sweep) |
| K6 | High | ICE restart without renegotiation; callee blind | FIXED (both-side callbacks + offer/answer restart) |
| K7/K8/K9 | High | Silent permission errors; no busy; media leak on failure | FIXED (toasts, busy, early handlers/cleanup) |
| K10/C3 | High | Ringtone stacking per snapshot | FIXED (once-per-call guard) |
| A1/A2-media | High | Download navigated away; signed-URL churn/expiry | FIXED (blob download + CORS + cache) |
| A3-media | Medium | B2 orphans on delete/clear | FIXED (removeAttachment wired) |
| A3/A4-auth | Medium | Username claim leaks on partial failure | FIXED (release/rollback) |
| M1/M2 | Medium | Retry wiped receipts; reaction race | FIXED (preserve + transaction) |
| G1/G2 | Medium | Non-atomic DM create; orphaned groups | FIXED (transaction + admin promotion) |
| F5 | Medium | B2 server MIME too broad (svg/html/js) | FIXED (aligned + disposition forcing) |
| F6 | Medium | Secret scan red on public key | FIXED (allowlist; scan PASS) |
| F3 | Medium | Orphaned Firestore-syntax storage.rules | FIXED (deleted) |
| P1/P2 | Medium | No SW caching; subpath-broken SW URLs; dead Reply action | FIXED |
| V2/V3 | Medium | Recorder async-start race; no onerror/ended handling | PARTIAL (teardown hardened earlier; onerror/ended still absent) |
| Bridge | Medium | No sender allowlist; UID leak; query token everywhere | FIXED (allowlist opt-in env; header-only except /qr) |
| Lint | Medium | ESLint 10 crash | FIXED (pinned v9) |
| UAT-CSP1 | Critical | RTDB long-polling fallback (`/.lp`, shard hosts `*.firebasedatabase.app`) blocked by CSP → sign-in/realtime hung where WebSocket unavailable | FIXED (script/frame/connect wildcards deployed; verified live) |
| UAT-V1 | High | CallModal 500ms poll reassigned `srcObject`, freezing remote video at 0×0 | FIXED (assign-on-change + play; verified live both directions) |
| UAT-B2 | High | Browser→B2 native upload CORS-blocked (bucket CORS applies to S3 API only) | FIXED (S3 SigV4 presigned PUT/GET + bucket CORS s3_put/post; verified upload/view/download live) |
| UAT-AUTH | Medium | AuthCallback "Verification problem" on happy path (spent code / dropped params) | FIXED (tolerate spent codes; missing params → login) |

## Open / accepted limitations

| ID | Severity | Issue | Status |
|---|---|---|---|
| O1 | Medium | Client-clock timestamps: skewed sender clocks affect ordering/unread/receipt edges | OPEN (documented; server timestamps would break string queries) |
| M4 | Medium | Clear chat wipes history for all participants (shared node); rules still allow participant delete | OPEN (per-user visibility is the real fix) |
| P3 | Medium | People search downloads all `users/`; presence can ghost after crash (no `onDisconnect`) | OPEN |
| N2 | High | Background Web Push sending does not exist | BLOCKED — needs service account (or Cloud Functions/Blaze) + `VAPID_PRIVATE_KEY` server env |
| GC | High | Group voice/video calling | BLOCKED — needs SFU (LiveKit envs documented; no UI shown) |
| TURN | Medium | STUN-only default: restrictive NATs may fail/one-way media | BLOCKED on provider config (`TURN_*` server envs; function ready) |
| DEV | Low | Audio device enumeration/selection | OPEN (browser default device used) |
| TEST | Medium | No RTDB emulator rule tests; no component/E2E suite | OPEN (unit tests added for calls/validation) |

## Verification

See TEST_REPORT.md for executed checks and honest PASS/PARTIAL/BLOCKED statuses per feature.

## v2.0 addendum (2026-12-13)
- SW silent-push guard + index no-cache headers: FIXED (deployed).
- Snapshot audit claims re-verified: all "Critical" items already superseded on this branch; `env.ts`/README leftovers fixed in `20e290d`.
- Decisions (user-confirmed): keep public-config fallback, keep B2 (no Firebase Storage migration), keep Groq proxy-only flag, group calls BLOCKED pending SFU.
