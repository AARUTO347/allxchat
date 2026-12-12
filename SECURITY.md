# Security Policy — ALLXCHAT

## Reporting a vulnerability

Please report suspected vulnerabilities privately to the repository owner via GitHub Security Advisories (Security tab → "Report a vulnerability") or by email to the developer. Include reproduction steps, affected origin(s), and impact. Do not open a public issue for exploitable flaws.

Please do not test against other users' accounts or data. Use your own test accounts only.

## Supported surfaces

- `https://allxchat-12a8b.web.app` (Firebase Hosting, primary)
- `https://allxchat.netlify.app` (Netlify + serverless functions)
- `https://aaruto347.github.io/allxchat/` (GitHub Pages static mirror)

Backends: Firebase Auth + Realtime Database (`allxchat-12a8b`), Backblaze B2 private bucket for media blobs, Groq via authenticated server proxy.

## Security posture (summary)

- **AuthZ in rules, not just UI**: RTDB rules require conversation membership; non-senders cannot alter message content/file fields; calls and the global incoming-call mirror are participant/caller-scoped (see `FIREBASE_SECURITY_AUDIT.md`).
- **Media**: browser → B2 direct upload only after a Netlify function verifies Firebase ID token + conversation membership (S3 SigV4 presigned URLs, 5-minute TTL). Bucket is private; CORS restricted to app origins. Legacy base64 attachments predate B2 and remain readable by design.
- **AI proxy**: Groq key lives only in server env; requests require a Firebase ID token; client `system` messages are rejected; output tokens capped.
- **TURN**: credentials are issued by an authenticated server function (`turn-credentials`); no TURN secrets in the client bundle.
- **Headers**: strict CSP (`script-src 'self'` + explicit hosts, `object-src 'none'`, `frame-ancestors 'none'`), `Permissions-Policy: camera=(self), microphone=(self), display-capture=(self), geolocation=()` on Firebase/Netlify/Vercel (GitHub Pages cannot set headers).
- **Repo hygiene**: CI enforces typecheck/lint/rules-invariants/tests/secret-scan (public Firebase web key allowlisted — it is a public client identifier, not a secret). Real secrets (Groq, B2 App Key, TURN, VAPID private) exist only in host environment variables.

## Known limitations (documented, not vulnerabilities per se)

- `users/` is readable by any authenticated user (people search); do not store sensitive data in public profile fields (`about` is visible to signed-in users).
- Clear-chat deletes shared history for all participants (by design in the current schema).
- Background push delivery is not wired (subscriptions are stored; no sender configured).
