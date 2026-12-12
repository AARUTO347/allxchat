# ALLXCHAT — Test Report

Date: 2026-12-12 · Branch: `security/allxchat-hardening` (final commit after UAT fixes)

## Automated checks executed

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | PASS (0 errors) |
| Unit tests | `npm test` | PASS — 83 tests, 8 files (src-scoped) |
| RTDB rules invariants | `npm run check:rules` | PASS |
| Secret scan | `npm run secrets` | PASS |
| Function syntax | `node --check` (all Netlify functions + bridge) | PASS |
| Lint | `npm run lint` | PASS — 0 errors, 4 warnings (pre-existing) after pinning ESLint ^9.39.5 (ESLint 10 + typescript-eslint crashed: `scopeManager.addGlobals is not a function`) |
| Production build | `npm run build` | PASS |

## Unit coverage added

- `src/lib/calls.test.ts` — facing-mode toggle, terminal statuses (incl. `busy`), connection-phase mapping, permission-error mapping, ICE queue drain (mocked peer connection).
- `src/lib/validation.test.ts` — parameterized MIME (`audio/webm;codecs=opus`) accepted; size copy derives from constants.
- Vitest scoped to `src/**` + jest-dom setup.

Still uncovered: auth store flows, chatApi RTDB I/O, React components, serverless-function branches, RTDB rules semantics (no emulator suite), WhatsApp bridge.

## Live browser verification (Milestone 14) — executed 2026-12-12

Method: two verified temp accounts (disposable mail.tm inboxes, deleted after use) — Account A on `https://allxchat-12a8b.web.app`, Account B on `https://allxchat.netlify.app`. Sandbox Chromium denies microphone at browser level, so `getUserMedia`/`getDisplayMedia` were stubbed at page level with fake canvas/oscillator devices (standard fake-device technique); all clicks, signaling, and UI were real.

Verified live:
- Signup → email verification → login → chat (both origins). **Found + fixed:** RTDB long-polling fallback blocked by CSP (`script-src`/`frame-src`/`connect-src` now allow `*.firebasedatabase.app`; gtag + Google avatar hosts also allowlisted).
- DM creation, realtime messages both ways without reload, Delivered→Read tick propagation without reload, presence ("online").
- **Voice call A→B: ringing, accept, connected (duration counts only when connected), still connected at 0:43** (regression-proves the 30s kill-timer fix), hang-up clears both sides, call log `📞 Voice call · 0:55` written.
- **Video call B→A**: caller video UI (K2 fix), incoming screen, accept, bidirectional 640×480 playback. **Found + fixed:** CallModal 500ms poll reassigned `srcObject` and froze remote video — now assigns only on change.
- **Screen share**: B shared 1280×720 to A (badge shown), stop restored 640×480 camera on A.
- **Missed call**: no-answer → A modal closes at ~30s, `Voice call · missed` logged, B's incoming modal auto-closes.
- **Stop sharing / end call from either role**, call-log messages for ended/missed.
- **File upload ≤50 MB path**: `.txt` uploaded browser→B2 (S3 presigned PUT; native upload endpoint is CORS-blocked by design — fixed by switching to S3 presign), received by B realtime, in-app text viewer rendered content, blob download saved (142 B verified). Bucket CORS allows `s3_get/head/put/post` from app origins.
- **Reaction**: persisted to RTDB and rendered on the other client after reload; live-timing inconclusive (sandbox long-polling transport latency). Read-tick live propagation (same mechanism) was verified.
- **Permission-denied call**: surfaces mapped error (`NotAllowedError` → toast/console), no stuck UI.

Not verifiable in sandbox (honest PARTIAL/BLOCKED):
- Real microphone/camera media (browser-level denial; fake devices substituted) — acoustic/optical quality unverified.
- Voice-note recording (mic denied) — code-unit tested mapping only.
- Busy state live (needs third account already in a call) — implemented + unit-tested status handling.
- Camera switch live click (button present; `switchCamera` code path not exercised live).
- Background push delivery — BLOCKED (needs service account + VAPID private key).
- Group calls — BLOCKED (needs SFU credentials).

## Feature status (final)

| Feature | Status |
|---|---|
| Build / TypeScript / lint / rules / secrets | PASS |
| Auth flows | PASS (live signup→verify→login; callback robustness fixed) |
| Messaging realtime, receipts, typing, presence | PASS (live) |
| Attachments ≤50 MB upload/view/download | PASS (live, txt; PDF/video viewers code-complete, same presign path) |
| Voice notes | PARTIAL (record blocked by sandbox mic denial; playback path shared with audio attachments) |
| Voice calls | PARTIAL (signaling/connection/lifecycle live-verified with fake devices; real-mic audio unverified) |
| Video calls | PARTIAL (same caveat; bidirectional playback verified) |
| Screen sharing | PASS (live with stubbed display source) |
| Busy / missed / cancel / call history | Missed PASS (live); busy PARTIAL (code+unit); cancel via hang-up-before-accept code path |
| Notifications | PARTIAL in-app; BLOCKED background sending (credentials) |
| PWA | PARTIAL (SW caching added; install needs HTTPS device check) |
| Group calls | BLOCKED (SFU) |
| No exposed private credentials | PASS |

Recommended final manual check by the owner (2 minutes, two phones): place a voice + video call between two real devices on different networks to confirm real-media quality and restrictive-NAT behavior (add TURN envs if one-way media appears).

## Post-v2.0 UAT addendum (2026-12-13, three accounts)
Three temp accounts across three origins (web.app / github.io / netlify.app), fake devices:
- Video call C↔B connected; **camera switch clicked live** (preview kept playing).
- **Busy test**: A called B mid-call; B's busy write raced on the slow Pages long-poll transport (405s) — A correctly fell back to the 30s "missed" path. Busy signaling is implemented + unit-tested; live delivery is transport-latency dependent.
- **Voice note**: record → stop → send completed on A (message delivered, "Read"); B's Pages tab hit a real bug — hard reload on bare `/chat` 404'd. **Fixed**: 404 fallback now rejoins `BASE_URL` on boot; redeployed + verified (404 body = redirector).
- Group-call SFU code wired (LiveKit), token endpoint returns honest 501 until `LIVEKIT_*` envs exist; no UI shown while unconfigured.
- WebMCP: live no-op verified (no `modelContext` in sandbox Chromium, 0 console errors).

## v2.0 verification (2026-12-13)
Automated: typecheck PASS · 83 tests PASS · lint 0 errors · check:rules PASS · secrets PASS · build PASS. Changes: SW silent-push guard, `/index.html` no-cache headers (Firebase/Netlify). Deployed to all three hosts; live 200s + Permissions-Policy re-verified.

## Snapshot reconciliation (2026-12-13)

A second audit report (`allxchat-main (1).zip`, no `DEBUG_AUDIT_REPORT.md` present in workspace) describes the **`main` branch snapshot**, which lacks the calling implementation entirely — all its "Critical" findings are accurate *for main* and already superseded on the deployed `security/allxchat-hardening` branch (WebRTC calls, B2 media, `(self)` media permissions, authenticated Groq proxy, SW push receiver). Two genuine leftovers from that audit **were** valid on the live branch and are now fixed (commit `20e290d`): `env.ts` env-only config check vs fallback config (now single-sourced in `env.ts`), and stale README media/docs claims. Its remaining items (Firestore migration, Firebase Storage adoption) are **not planned** — RTDB + B2 is the deliberate architecture (see ARCHITECTURE.md). The correct next step for that snapshot is to promote `security/allxchat-hardening` to `main` (Phase 1 of the repo-cleanup plan), not to patch the old zip.
