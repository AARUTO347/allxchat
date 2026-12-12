# ALLXCHAT — Architecture

Product: **ALLXCHAT** (developer: Abhishek Solanki). React 18 + TypeScript + Vite, Firebase Auth + Realtime Database (RTDB), Backblaze B2 for media blobs, Netlify serverless functions for privileged operations, Zustand stores, Tailwind CSS.

## Runtime topology

```
Browser (SPA)
  ├─ Firebase Hosting / Netlify / GitHub Pages (static dist/)
  ├─ Firebase Auth (email/password + Google), session persisted locally
  ├─ Firebase RTDB  allxchat-12a8b-default-rtdb.asia-southeast1.firebasedatabase.app
  │     users/ usernames/ userConversations/ conversations/{cid}/messages/
  │     presence/ typing/ calls/ incomingCalls/ pushSubscriptions/
  ├─ Netlify Functions (authenticated, membership-checked)
  │     groq · b2-sign-upload · b2-sign-download · b2-delete · turn-credentials
  ├─ Backblaze B2 bucket `allxchat-media` (private, SSE-B2) — media blobs only
  └─ Groq API (via server proxy only; key in server env)
```

## Frontend map

| Area | Entry points |
|---|---|
| Boot / routing | `src/main.tsx`, `src/App.tsx` (ProtectedRoute; `/chat`, `/chat/:id`, `/ai` protected) |
| Auth | `src/stores/authStore.ts`, `src/pages/*Auth*`, `VerifyEmailPage`, `AuthCallbackPage` |
| Chat data layer | `src/lib/chatApi.ts` (all RTDB access), `src/types/chat.ts` (row → camelCase mapping) |
| Realtime | `src/hooks/useChatRealtime.ts` (conversation index + per-conversation message listeners, snapshot-signature propagation), `src/hooks/useMessages.ts` (paged load + merge), `src/hooks/usePresence.ts`, `src/hooks/useTyping.ts` |
| Media | `src/lib/storage.ts` (B2 presigned upload/download, signed-URL cache), `src/components/chat/FileViewerModal.tsx`, `MessageBubble.tsx` |
| Voice notes | `src/components/chat/MessageInput.tsx` (MediaRecorder, leak-proof teardown) |
| Calls | `src/lib/calls.ts`, `src/hooks/useCall.ts`, `src/components/chat/CallModal.tsx` — see WEBRTC_ARCHITECTURE.md |
| Notifications | `src/lib/notifications.ts`, `public/sw.js` (push receiver + app-shell cache) |
| PWA | `public/manifest.webmanifest`, `public/sw.js` |
| AI | `src/lib/groq.ts` → Netlify `groq` function (auth required) |

## Data model (RTDB)

- `users/{uid}` — profile `{username, displayName, avatarUrl(data URL), about, isOnline, lastSeen, createdAt, updatedAt}`.
- `usernames/{username}` — `{uid}` claim node (transactional claim/release).
- `userConversations/{uid}/{cid} = true` — per-user conversation index.
- `conversations/{cid}` — `{isGroup, title, avatarUrl(data URL), createdBy, directKey, participantIds{}, roles{}, joinedAt{}, lastReadAt{}, lastDeliveredAt{}, lastMessageAt, createdAt, updatedAt}`.
- `conversations/{cid}/messages/{msgId}` — `{clientId, senderId, content, messageType(text|image|audio|file|call), filePath, fileName, fileMime, fileSize, recipientCount, createdAt(ISO client clock), deliveredAtBy{}, readAtBy{}, reactions{emoji{uid:true}}}`. IDs are deterministic `msg_{clientId}` for idempotent retry.
- `calls/{cid}/{callId}` — WebRTC signaling (see WEBRTC_ARCHITECTURE.md).
- `incomingCalls/{uid}/{callId}` — global incoming-call mirror for the callee.
- `presence/{uid}`, `typing/{cid}/{uid}`, `pushSubscriptions/{uid}/{sha256(endpoint)}`.

All timestamps are client ISO strings (known limitation: clock skew can affect ordering/unread edges; server timestamps were not adopted to avoid breaking existing string-comparison queries).

## Media storage

New uploads go **directly browser → Backblaze B2** after a Netlify function verifies the Firebase ID token (`accounts:lookup` with the public web API key) and conversation membership (RTDB REST with the caller's token). RTDB stores only `filePath = "b2:{bucket}:{objectKey}"` + metadata (≤50 MB). Legacy `data:` URL attachments remain readable forever; nothing is migrated or deleted. Avatars/group photos remain small resized data URLs in RTDB. Details + trust boundaries: FIREBASE_SECURITY_AUDIT.md.

## Deployment

Three static hosts serve the same `dist/` build: Firebase Hosting (primary, + RTDB rules), Netlify (+ functions), GitHub Pages (subpath `/allxchat/`, built with `VITE_BASE=/allxchat/`). Vercel config (`vercel.json` + `api/groq.js`) is maintained for parity; B2 functions exist only on Netlify, and clients fall back to `https://allxchat.netlify.app/.netlify/functions/...` cross-origin. See DEPLOYMENT_GUIDE.md.

## WhatsApp bridge

`whatsapp-bridge/` is an optional **local-only sidecar**, not referenced by the web app. It relays WhatsApp messages into ALLXCHAT as a bot user and can answer `!ai`/`!chat`/`!status` from owner numbers. Legacy relative to the deployed product; hardened (token-gated localhost API, owner allowlist) but not deployed. Its WA-Web session currently depends on upstream `whatsapp-web.js` compatibility.
