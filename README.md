# ALLXCHAT

ALLXCHAT — Made by AARUTO. A WhatsApp-grade realtime chat app built with React, Firebase Realtime Database and Groq AI.

## Live

| Host | URL |
|---|---|
| Firebase Hosting (primary) | https://allxchat-12a8b.web.app |
| Netlify | https://allxchat.netlify.app |
| GitHub Pages | https://aaruto347.github.io/allxchat |

## Stack

- React 18 + Vite 6 + TypeScript
- Firebase Auth (email/password + Google)
- Firebase Realtime Database (Singapore, `asia-southeast1`)
- Groq AI via serverless proxy (Netlify Function / Vercel Function)
- Media blobs in Backblaze B2 (private bucket) via authenticated presigned uploads (≤50 MB); RTDB stores only object keys + metadata. Legacy data-URL attachments remain readable.
- WhatsApp bridge (`whatsapp-bridge/`) relays real WhatsApp messages into ALLXCHAT

## Quick start

```powershell
npm install
npm run dev
```

Env vars (never commit `.env.local`): see `.env.example`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run typecheck` | `tsc -b` strict check |
| `npm run test` | Vitest unit tests |
| `npm run lint` | ESLint |
| `npm run check:rules` | Static assertions over `database.rules.json` |
| `npm run secrets` | Secret scan over tracked files |
| `npm run build` | Production build (tsc + vite) |

## Docs

- `ARCHITECTURE.md` – data model and realtime flows
- `SECURITY.md` – disclosure policy + security posture
- `FIREBASE_SECURITY_AUDIT.md` – rules/proxy/media security audit
- `WEBRTC_ARCHITECTURE.md` – 1:1 voice/video signaling, ICE/TURN, screen share
- `DEPLOYMENT_GUIDE.md` – hosts, env vars, deploy + smoke checks
- `AUDIT_REPORT.md`, `BUG_TRACKER.md`, `IMPLEMENTATION_PLAN.md`, `TEST_REPORT.md` – mission audit artifacts

## The WhatsApp bridge

```powershell
cd whatsapp-bridge
npm install
npm start
```
Then scan the QR at `http://localhost:3000/qr?t=<BRIDGE_TOKEN>` (token auto-generated into `whatsapp-bridge/.env` on first run) with WhatsApp → Linked Devices.
Bot sign-in creds live in `whatsapp-bridge/.env` (gitignored). See `whatsapp-bridge/README.md`.

## Contributing

See `CONTRIBUTING.md`.
