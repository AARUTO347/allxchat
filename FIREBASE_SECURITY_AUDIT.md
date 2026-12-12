# ALLXCHAT — Firebase Security Audit

Scope: Firebase Auth, Realtime Database rules/schema, B2 storage functions, serverless proxies, hosting headers. Date: 2026-12-12. Codebase: `security/allxchat-hardening`.

## Summary

| Area | Verdict |
|---|---|
| Auth boundaries | Enforced (email-verified gate in routes; `/ai` now protected) |
| RTDB membership rules | Enforced for conversations, messages, typing, calls, incomingCalls |
| Message integrity | Non-senders can no longer change content/file fields (rules) |
| Media (B2) | Server-side token + membership verification on all functions; private bucket; CORS restricted to app origins |
| Groq proxy | Firebase-authenticated, system-role injection rejected, tokens capped |
| TURN credentials | Server env only, authenticated fetch |
| Push subscriptions | Hashed keys; write owner-only; **sending BLOCKED** (needs service account + VAPID private key) |
| Secrets in repo | None found (`npm run secrets` PASS with public-key allowlist) |

## Findings & fixes applied

1. **Permissions-Policy disabled media (High, fixed).** `camera=(), microphone=()` in firebase.json/netlify.toml/vercel.json blocked `getUserMedia` at the header level. Now `camera=(self), microphone=(self), display-capture=(self), geolocation=()` on all three hosts. GitHub Pages cannot set headers (default-allow).
2. **Unauthenticated Groq proxies (High, fixed).** Both `netlify/functions/groq.js` and `api/groq.js` accepted any caller (no-Origin bypass), accepted client `system` messages, uncapped `max_tokens`. Fixed: Firebase ID-token verification (401), `system` role rejected, `max_tokens ≤ 2048`, error text corrected. Client sends the user's ID token; direct-from-browser key path removed.
3. **Non-sender message tampering (High, fixed).** RTDB message `.validate` now requires content/file/metadata fields to be unchanged unless the writer is the sender (receipts/reactions by others still work). Residual: any participant can still *delete* any message node (required by the advertised clear-chat feature, which wipes shared history). Per-user clear visibility is the correct long-term fix.
4. **Call forgery surface (Medium, improved).** Calls require conversation membership; ICE candidates are writer-scoped (`$uid == auth.uid`); `incomingCalls` mirror writes require caller==auth + participant, deletes by owner/caller. Residual: a participant can still write a fake call node for themselves/other participants (no caller-binding in rules) — impact limited to ringing spam within a conversation the attacker already belongs to.
5. **B2 MIME/disposition (Medium-High, fixed).** Server allowlist aligned to the client allowlist (no `image/svg+xml`, `text/html`, `text/javascript`); parameterized MIME (`;codecs=…`) normalized client + server; download disposition forced to `attachment` for non-inline-safe types; rate limits on all three B2 functions.
6. **Secret scan false positives (Medium, fixed).** Scanner allowlists the exact public Firebase web key (public by design), expands patterns (B2/TURN keys, generic assignments, GitHub tokens), skips export bundles. `gh-pages-export/` + zip untracked and gitignored.
7. **Orphaned `storage.rules` (Medium, removed).** The file used Firestore `get()` syntax in an RTDB-only app, was never deployed, and described paths the app does not use. Deleted; media lives in B2 with function-enforced auth. **Warning:** if a Firebase Storage bucket is ever initialized in the console, configure explicit rules first — never leave default rules.
8. **User enumeration (Low, accepted).** `users/.read: auth != null` lets any signed-in user enumerate profiles (required by people search). Documented trade-off for a small chat app.
9. **Push (BLOCKED).** Subscriptions now store correctly (SHA-256 endpoint keys, resync on subscribe, unsubscribe on sign-out). Sending requires either a Firebase service account in a Netlify function or a Cloud Function RTDB trigger (Blaze) plus `VAPID_PRIVATE_KEY`. RTDB rules correctly deny reading other users' subscriptions, so no client-side sender is possible. Until configured: in-app notifications only (tab hidden), no background delivery.

## What is NOT a secret

The Firebase web API key (`AIza…`) is a public client identifier; security rests on Auth + RTDB rules + authorized domains + serverless verification. It is allowlisted in the secret scanner by exact value. Real secrets (Groq server key, B2 App Key, TURN credentials, VAPID private key) live only in host env vars.

## Rules verification

`npm run check:rules` asserts string-level invariants (membership gates, enums incl. `busy`/`cancelled`, 50 MB metadata cap, content-immutability guard, incomingCalls owner/caller rules). It does **not** prove rule semantics — an RTDB emulator suite remains future work (documented in TEST_REPORT.md).

## Deployment of rules

```bash
npx firebase-tools@15 deploy --only database --project allxchat-12a8b
```
Review the diff before deploying; never deploy permissive/default rules.
