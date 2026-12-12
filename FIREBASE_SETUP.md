# ALLXCHAT — Firebase Setup

Project: `allxchat-12a8b` (Spark). Services in use: **Auth + Realtime Database only**. Firestore and Firebase Storage are **not used** (media blobs live in Backblaze B2; see ARCHITECTURE.md). The web API key is a public client identifier — security comes from Auth + rules + serverless verification.

## 1. Authentication
- Providers: Email/Password + Google.
- Authorized domains: `allxchat-12a8b.web.app`, `allxchat-12a8b.firebaseapp.com`, `allxchat.netlify.app`, `aaruto347.github.io`, `localhost`.
- Email verification enforced by route guard; sign-in re-checks `emailVerified` server-side.

## 2. Realtime Database
- URL: `https://allxchat-12a8b-default-rtdb.asia-southeast1.firebasedatabase.app`
- Rules file: `database.rules.json` (deploy: `npx firebase-tools@15 deploy --only database --project allxchat-12a8b`). Membership-gated conversations/messages/typing/calls/incomingCalls; non-senders cannot change content; writer-scoped ICE candidates and reactions. Run `npm run check:rules` before every deploy. **Never deploy public (`true`) rules.**
- No emulator suite yet — rules are statically invariant-checked only (see REMAINING_ISSUES.md).

## 3. Client configuration
Resolved in `src/lib/env.ts` (single source; env vars win, public-config fallback for env-less builds). Required `VITE_FIREBASE_*` — see `.env.example`. Set them in Netlify/Vercel env for builds that should not rely on the fallback.

## 4. Serverless functions (Netlify)
`groq` (Groq proxy), `b2-sign-upload` / `b2-sign-download` / `b2-delete` (B2 presigning), `turn-credentials`. All verify Firebase ID tokens via Identity Toolkit `accounts:lookup`; B2 functions additionally verify conversation membership via RTDB REST with the caller's token. Server envs: `GROQ_API_KEY`, `B2_KEY_ID`, `B2_APP_KEY`, `B2_BUCKET_ID`, `B2_BUCKET_NAME`, `B2_ENDPOINT`, optional `TURN_*`.

## 5. Backblaze B2 (media)
Private bucket (e.g. `allxchat-media`), SSE-B2, bucket-scoped App Key, CORS for app origins with `s3_get/head/put/post`. RTDB stores `filePath = b2:{bucket}:{key}` + metadata ≤50 MB. Legacy `data:` attachments remain readable.

## 6. Push (BLOCKED)
Subscriptions are stored at `pushSubscriptions/{uid}/{sha256(endpoint)}`. **Sending** requires a service account (Netlify function or Cloud Functions on Blaze) + `VAPID_PRIVATE_KEY` server env. Until then only in-app notifications (tab hidden) work. RTDB rules deny reading others' subscriptions by design.
