# ALLXCHAT — Implementation Plan & Milestone Log

Branch: `security/allxchat-hardening` · Mission date: 2026-12-12

| Milestone | Scope | Status |
|---|---|---|
| 0. Discovery & backup | Restored 0-byte-corrupted tracked files from git; switched to deployed branch; 3 parallel audits → AUDIT_REPORT.md | DONE |
| 1. Build/TS diagnostics | Baseline typecheck/tests; identified ESLint 10 crash | DONE |
| 2. Auth repair | Verification dead-end (reload flow + `?verified=1`), username claim rollback/release, signup verification-send tolerance, sign-out push unsubscribe, `/ai` route protection | DONE (unit-verified; browser UAT pending) |
| 3. Messaging repair | Realtime signature propagation (reactions/deletes/receipts), pagination merge, listener pruning, retry idempotency, transactional reactions, atomic DM creation, admin promotion, title-cap unification | DONE (needs 2-user live check) |
| 4. Attachments & voice notes | MIME-parameter fix (V1), blob downloads + bucket CORS + signed-URL cache, upload progress wiring, B2 orphan cleanup on delete/clear, 50 MB end-to-end | DONE (needs live upload check) |
| 5. Voice calling | 30s-kill fix, busy state, global incoming mirror, permission toasts, ICE via `onChildAdded`, early ICE handler, ICE restart renegotiation, terminal-then-remove, connection phases | DONE (needs live 2-device call) |
| 6. Video calling | K2 callType fix, camera switch, fullscreen, PiP, "connected" only when WebRTC connects | DONE (needs live check) |
| 7. Screen sharing | `getDisplayMedia`, replace/add track paths, browser-stop auto-restore, indicator, end-call cleanup | DONE (needs live check) |
| 8. Group calling (SFU) | Architecture + env template only; no fake UI | BLOCKED (needs LiveKit credentials) |
| 9. Notifications | Subscription key/resync/sign-out fixes, scope-relative SW, functional mark-read, app-shell caching | PARTIAL (sending BLOCKED: service account + VAPID private key) |
| 10. Firebase security | Rules: busy enum, incomingCalls, content-immutability; Groq auth; B2 MIME/disposition alignment; storage.rules removal; secret-scan fix | DONE (`check:rules` + secrets PASS; emulator suite OPEN) |
| 11. Netlify/PWA config | Permissions-Policy `(self)` ×3 hosts, CSP B2 sync (Vercel), `/sw.js` no-cache, SPA routing preserved | DONE (verify live headers post-deploy) |
| 12. Responsive UI | CallModal status/share/switch/fullscreen/PiP; existing layouts preserved | DONE (visual check pending) |
| 13. Automated tests | `calls.test.ts` (phases, terminal states, ICE queue drain, permission mapping), parameterized-MIME test, vitest scoping + jest-dom setup | DONE (83 tests PASS) |
| 14. Browser integration | Two-account live UAT (web.app vs netlify.app): chat realtime, read ticks, voice call >30s survival, video both ways, screen share, missed call, B2 file viewer/download, reaction persistence. UAT found + fixed: CSP RTDB long-polling/shard hosts, CallModal srcObject reset freezing remote video, B2 native-upload CORS (switched to S3 presign), AuthCallback spent/missing code handling | DONE (fake media devices; see TEST_REPORT.md) |
| 15. Production deploy | Firebase Hosting + RTDB rules, Netlify (site+functions), GitHub Pages rebuild, git push | DONE (see DEPLOYMENT_GUIDE.md) |

Explicitly out of scope: Firestore migration, Firebase Storage adoption, E2E encryption, migrating legacy base64 attachments, WhatsApp bridge deployment.
