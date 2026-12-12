# ALLXCHAT — Deployment Guide

Hosts: **Firebase Hosting** (primary) + **Netlify** (functions host) + **GitHub Pages** (subpath). Vercel config maintained for parity.

## Prerequisites

- Node 20+, npm.
- Firebase project `allxchat-12a8b` (Spark) with Auth + RTDB enabled; CLI logged in.
- Netlify site `allxchat` linked locally (`netlify link`).
- Backblaze B2 private bucket (e.g. `allxchat-media`) + bucket-scoped App Key.
- Groq API key (server env only).

## Environment variables

Client (build-time, public only): `VITE_FIREBASE_*`, `VITE_VAPID_PUBLIC_KEY` — see `.env.example`. The app also carries the public Firebase web config as fallback for env-less builds.

Server-only (Netlify site env / Vercel env — **never** `VITE_*`, never commit):
`GROQ_API_KEY`, `B2_KEY_ID`, `B2_APP_KEY`, `B2_BUCKET_ID`, `B2_BUCKET_NAME`, `B2_ENDPOINT`, and optionally `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`.

Set on Netlify:

```bash
npx netlify env:set GROQ_API_KEY <key>
npx netlify env:set B2_KEY_ID <id>
npx netlify env:set B2_APP_KEY <secret>
npx netlify env:set B2_BUCKET_ID <id>
npx netlify env:set B2_BUCKET_NAME allxchat-media
npx netlify env:set B2_ENDPOINT https://s3.eu-central-003.backblazeb2.com
# optional TURN:
npx netlify env:set TURN_URL "turns:host:5349?transport=tcp"
npx netlify env:set TURN_USERNAME <user>
npx netlify env:set TURN_CREDENTIAL <secret>
```

B2 bucket CORS must allow the app origins for `s3_get`/`s3_head` (configured via `b2_update_bucket`; origins: web.app, firebaseapp.com, netlify.app, aaruto347.github.io, localhost:5173).

## Build & verify (local)

```bash
npm ci
npm run typecheck
npm test
npm run check:rules
npm run secrets
npm run lint
npm run build        # -> dist/
```

All must pass before deploying. `npm run secrets` allowlists only the known public Firebase web key.

## Deploy

```bash
# Firebase Hosting + RTDB rules (review rules diff first!)
npx firebase-tools@15 deploy --only hosting,database --project allxchat-12a8b

# Netlify (site + functions; env changes require this redeploy)
npx netlify deploy --prod --dir dist --functions netlify/functions

# GitHub Pages (subpath build into gh-pages branch via worktree)
$env:VITE_BASE='/allxchat/'
npm run build -- --outDir dist-pages
git worktree add ../allxchat-gh-pages gh-pages
# replace worktree contents with dist-pages, commit, push
```

Git: push `security/allxchat-hardening` (source) and `gh-pages` (built site) to `origin`.

## Post-deploy smoke checks

```bash
curl -sI https://allxchat-12a8b.web.app/ | grep -i permissions-policy   # camera=(self)...
curl -sI https://allxchat.netlify.app/ | grep -i permissions-policy
curl -s -X OPTIONS https://allxchat.netlify.app/.netlify/functions/b2-sign-upload \
  -H "Origin: https://allxchat.netlify.app" -H "Access-Control-Request-Method: POST" -D -
curl -sI https://aaruto347.github.io/allxchat/
```

Then, with two accounts (two browsers/origins): send a message (real-time), place a voice and a video call (both directions, mute/camera/screen-share), upload a >10 MB file and a `.txt` (viewer + download), trigger missed (30 s) and busy paths.

## Group calling (BLOCKED)

Requires an SFU (LiveKit recommended): set `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` server-side and implement the token function per WEBRTC_ARCHITECTURE.md §7. No group-call UI ships until then.

## Background push (BLOCKED)

Requires a sending backend: Firebase service account in a Netlify function (or Cloud Functions RTDB trigger on Blaze) + `VAPID_PRIVATE_KEY` server env. Subscription storage is fixed; delivery is not wired.
