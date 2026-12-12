# ALLXCHAT — Test Report

Date: 2026-12-12 · Branch: `security/allxchat-hardening`

## Automated checks executed

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | PASS (0 errors) |
| Unit tests | `npm test` | PASS — 83 tests, 8 files (src-scoped) |
| RTDB rules invariants | `npm run check:rules` | PASS (incl. busy/cancelled enums, incomingCalls, content guard, 50 MB cap) |
| Secret scan | `npm run secrets` | PASS (public Firebase web key allowlisted by exact value) |
| Function syntax | `node --check` on all Netlify functions + bridge | PASS |
| Lint | `npm run lint` | See below* |
| Production build | `npm run build` | See below* |

\* Final lint/build numbers recorded after the ESLint v9 pin + full verification pass in this mission; see git history for the exact run output. ESLint 10 crashed with `scopeManager.addGlobals is not a function` (typescript-eslint incompatibility) — pinned to ESLint ^9.39.1.

## Test coverage added in this mission

- `src/lib/calls.test.ts` — `nextFacingMode`, `isTerminalCallStatus` (incl. `busy`), `mapConnectionPhase` (connected/failed/reconnecting/closed/connecting), `mediaPermissionMessage` mapping (denied/missing/busy/fallback), ICE queue drain order + invalid-candidate tolerance (mocked `RTCPeerConnection`/`RTCIceCandidate`).
- `src/lib/validation.test.ts` — parameterized MIME (`audio/webm;codecs=opus`) acceptance; size-copy assertions derive from constants.
- Vitest scoped to `src/**` with jest-dom setup (`src/test-setup.ts`).

Still uncovered: auth store flows, chatApi RTDB I/O, React components, serverless functions (auth/CORS branches), RTDB rules semantics (no emulator suite), WhatsApp bridge.

## Feature status (acceptance criteria)

| Feature | Status | Evidence / notes |
|---|---|---|
| App builds | PARTIAL | Build run in verification pass; see command table after final run |
| TypeScript checks | PASS | `tsc -b` clean |
| Authentication (register/login/logout/verify/reset) | PARTIAL | Code repaired (verification reload flow, rollback); needs live 2-account browser UAT |
| Two users communicate + realtime sync | PARTIAL | Existing behavior + signature propagation fix; needs live check |
| Read receipts / typing | PARTIAL | Payload now carries receipt fingerprints; needs live check |
| Attachments upload/download (≤50 MB, progress) | PARTIAL | B2 presigned flow + blob download + CORS set on bucket; needs live 20–45 MB upload check |
| Voice messages record/play | PARTIAL | MIME-param bug fixed + unit test; mic-leak teardown hardened previously; needs live mic check |
| Real voice calls (2 users) | PARTIAL | 30s-kill, busy, ICE, TURN-fetch, global ringing implemented; mocked tests pass; **live media not yet verified in this mission** |
| Real video calls | PARTIAL | K2 fix + camera switch/fullscreen/PiP; same live caveat |
| Accept/reject/end calls | PARTIAL | State machine + terminal-then-remove; needs live check |
| Mute / camera toggle | PARTIAL | track.enabled toggles; needs live check |
| Screen sharing | PARTIAL | Implemented (replace/add paths); needs live check |
| Call history (in-chat log) | PARTIAL | `call` messages with outcome/duration; needs live check |
| Firebase rules tested | PARTIAL | Static invariants PASS; no emulator suite (OPEN) |
| Notifications | BLOCKED (sending) / PARTIAL (in-app) | Subscriptions fixed; sender needs service account + VAPID private key |
| Mobile/desktop layouts | PARTIAL | Existing responsive design preserved; spot-check in browser UAT |
| PWA installability | PARTIAL | Manifest/icons complete; SW app-shell caching added; install needs HTTPS live check |
| No exposed private credentials | PASS | Secret scan PASS; B2/Groq/TURN keys server-env only |
| Netlify production build | PARTIAL | Deploy in final step; verify live 200s + headers |

Group calling: **BLOCKED** (SFU credentials required — see WEBRTC_ARCHITECTURE.md §7). It is not marked complete anywhere.

## Browser verification (Milestone 14)

Procedure: two temp accounts — Account A on `https://allxchat-12a8b.web.app`, Account B on `https://allxchat.netlify.app` (separate origins/storage). Verify: DM message realtime both ways; voice call (ring → accept → bidirectional audio → hang up, tracks stop); video call + camera switch; screen share start/stop; missed (30 s no-answer) and busy (callee in call) logs; >10 MB file upload + `.txt` viewer + download; voice-note record/cancel (mic released).

Result: PENDING — recorded here after execution.
