# ALLXCHAT v2.0 — Repair Plan (from verified state)

Branch: `security/allxchat-hardening`. Starting commit: `90c6326` (2026-12-13).
Method: every prompt claim re-verified against this branch before action; no `main`-snapshot defects re-applied blindly.

## Verified starting state (prompt claim → reality on this branch)

| Prompt claim | Reality | Action |
|---|---|---|
| Permissions-Policy blocks camera/mic | Fixed: `(self)` on Firebase/Netlify/Vercel; live headers verified | None (regression-guarded by deploy) |
| `env.ts` ignores fallback config | Was true; fixed `20e290d` (single-source config) | None |
| `Boolean(devKey()) \|\| true` always-configured | Removed in prior mission; proxy-only + server auth | **Decision: keep** (user-confirmed) |
| Attachments Base64 in RTDB | Superseded: B2 presigned (uploads verified live) | **Decision: keep B2** (user-confirmed); Firebase Storage migration NOT planned (Blaze + rewrite) |
| No WebRTC calling | Superseded: full engine, live-verified with fake devices | None; real-device confirmation remains owner's 2-minute check |
| No screen sharing | Implemented + live-verified | None |
| Groq proxy unauthenticated | Fixed: token verify, role reject, caps, rate limit | None |
| `sw.js` no push handler | Push receiver + app-shell cache exist | Silent-push visibility guard added this mission |
| README Firestore/Storage claims | Fixed `20e290d` | None |

## This mission's changes

1. `public/sw.js` — show a notification even for empty/silent pushes (userVisibleOnly policy compliance).
2. `firebase.json` / `netlify.toml` — `Cache-Control: no-cache` for `/index.html` (stale-shell prevention; `/sw.js` already no-cache).
3. Docs: `REPAIR_PLAN.md` (this file), `CHANGELOG.md`, `FINAL_AUDIT_REPORT.md`, `WEBRTC_SETUP.md`, `FIREBASE_SETUP.md`, `REMAINING_ISSUES.md`; status refresh in `BUG_TRACKER.md` / `TEST_REPORT.md`.

## Explicitly NOT planned (user-confirmed decisions)
- Firebase fallback removal — **kept** (public web key; env-less deploys depend on it).
- Firebase Storage migration — **rejected**; B2 presigned stays.
- Groq health probe — **rejected**; proxy-only stays.
- Group calls — **BLOCKED** pending LiveKit credentials (architecture in WEBRTC_ARCHITECTURE.md §7).

## Acceptance mapping
See FINAL_AUDIT_REPORT.md for per-criterion PASS/PARTIAL/BLOCKED. Group calling has its own BLOCKED status and is not marked complete.
