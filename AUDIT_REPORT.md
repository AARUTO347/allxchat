# ALLXCHAT — Audit Report (Milestone 0)

Date: 2026-12-12 · Branch: `security/allxchat-hardening` · Method: three parallel read-only codebase audits (auth/messaging/RTDB; calls/media/notifications/PWA; config/deploy/tests/bridge) + direct inspection. Every finding below was verified in source at HEAD `a9863ce` (plus follow-up fixes in this mission).

## Architecture in one paragraph

React 18/TypeScript/Vite SPA; Firebase Auth + RTDB for data; B2 (private bucket) for media blobs via authenticated Netlify functions; Groq via authenticated server proxy; Zustand stores; three static hosts (Firebase primary, Netlify functions, GitHub Pages subpath) + maintained Vercel config. Full map: ARCHITECTURE.md.

## Critical findings (fixed in this mission)

| ID | Finding | Evidence | Fix |
|---|---|---|---|
| K1 | Every accepted call killed at 30s and logged "missed" | `useCall.ts`: missed timer never cleared on accept | Timer stored in ref; cleared on accept/end/unmount/new call |
| K2 | Outgoing video calls rendered as voice calls | `ChatPage.tsx` passed `incomingCall?.type \|\| 'voice'` (null when outgoing) | `activeCall?.type \|\| incomingCall?.type` |
| PP1 | `Permissions-Policy: camera=(), microphone=()` blocked all media capture on Firebase/Netlify/Vercel | `firebase.json:27`, `netlify.toml:19`, `vercel.json:19` | `(self)` camera/mic/display-capture on all three |
| N1 | Push subscriptions could never be stored (endpoint URL used as RTDB key → throws) | `notifications.ts` raw endpoint key | SHA-256 hashed keys |
| V1 | Voice notes discarded in Chrome/Firefox (`audio/webm;codecs=opus` rejected) | `validation.ts` exact MIME lookup | Parameter stripping client + server + recorder |

## High findings (fixed)

- **R1** Reactions/deletes/read-receipts never propagated realtime (seen-id filter). → Snapshot-signature propagation + richer subscription payload.
- **R2** Live refetch destroyed paginated older history. → Merge latest page into loaded history.
- **R3** Message listeners for removed conversations leaked. → Pruning in `syncMessageListeners`.
- **A2** Email-verification dead end (no reload path; callback dropped `?verified=1`; unverified sign-in signed out). → "I've verified" reload button + callback param.
- **A6** `/ai` route unprotected (Groq cost abuse). → Wrapped in ProtectedRoute.
- **S1** Any participant could edit anyone's message content. → Rules content-immutability guard (delete residual documented).
- **K3** Incoming calls only surfaced in the open conversation. → Global `incomingCalls/{uid}` mirror + listener.
- **K7/K8/K9** Silent permission errors, no busy state, media leak on signaling failure. → Toasts (`mediaPermissionMessage`), `busy` end-to-end, early ICE handler + cleanup paths.
- **F2** Groq proxies unauthenticated, system-injection, uncapped tokens. → Auth + role rejection + caps (both hosts).
- **A1/A2 (media)** Download navigated away instead of saving; signed URLs re-minted per render, expiring mid-playback. → Blob download, bucket CORS, 4-minute signed-URL cache with in-flight dedupe.
- **A3** Deleted/cleared files orphaned in B2. → `removeAttachment` wired into delete + clear paths.
- **G1/G2** Direct-chat creation could clobber messages; sole-admin leave orphaned groups. → Transactional create-if-absent + index repair; earliest-member admin promotion.

## Medium findings (fixed or documented)

- Username claim leaks on signup/rename partial failures → release/rollback added (A3/A4).
- Retry overwrote receipts/reactions → idempotent preserve on existing `msg_{clientId}` (M1).
- Reaction toggle race → `runTransaction` (M2).
- Group title cap inconsistency (80 vs 200) → unified at `MAX_GROUP_TITLE`.
- Server/client MIME drift + stale "5 MB" copy → aligned; copy derives from constants.
- ICE candidates lost early / replayed duplicates → handler assigned before offer; `onChildAdded`.
- Hang-up race stranding peers → terminal status written before node removal; mirrors cleaned in `removeCall`.
- Secret scanner false-positived on the public Firebase web key (CI red before tests) → exact-value allowlist + broader patterns; export bundles untracked.
- Orphaned Firestore-syntax `storage.rules` in an RTDB-only app → deleted.
- ESLint 10 + typescript-eslint crash (`scopeManager.addGlobals`) → pinned ESLint v9 line; lint scoped to `src`.
- WhatsApp bridge: any sender could relay/AI; `!status` leaked UID; token via query on all routes, non-constant-time compare → owner allowlist env, UID removed, header-only except `/qr`, `timingSafeEqual`.
- PWA: no SW fetch caching; root-absolute SW URLs broke subpath hosting; dead Reply action → app-shell cache, scope-relative URLs, Reply removed.
- Vitest collected junk dirs outside `src/` → scoped `include`, jest-dom setup.

## Known limitations (not fixed here — see BUG_TRACKER.md)

Client-clock timestamps (skew edges); clear-chat wipes shared history for all participants; people search full-table scan; presence ghosts after crash (no `onDisconnect` yet); background push sending BLOCKED (needs service account + VAPID private key); group calls BLOCKED (needs SFU); audio-device selection not implemented; RTDB rules lack emulator tests.
