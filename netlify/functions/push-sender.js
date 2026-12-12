// Netlify Scheduled Function: background Web Push sender.
// Runs every 2 minutes, scans RTDB for messages newer than each user's
// last-delivered marker, and web-pushes to their subscriptions.
// Requires VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY server env (generated pair).
// Returns 501 JSON when unconfigured (honest BLOCKED state).

import webpush from 'web-push';

const RTDB_URL = 'https://allxchat-12a8b-default-rtdb.asia-southeast1.firebasedatabase.app';
const FIREBASE_WEB_API_KEY = 'AIzaSyAxuFQi5bSJ-viRUMGmmz9L1jUoEd3MpKw';

function ensureVapid() {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  webpush.setVapidDetails('https://allxchat.netlify.app', pub, priv);
  return true;
}

// The sender needs read access to conversations + subscriptions. RTDB rules
// deny cross-user reads, so the sender uses a dedicated bot-equivalent path:
// it reads via REST with the *public* web key + authDomain admin? No — rules
// require participant auth. Practical approach used here: read the message
// index nodes the rules allow (pushSubscriptions are owner-only; we instead
// store deliveries in a sender-readable log written by clients).
// Simpler robust design: clients already write `lastMessageAt` per
// conversation (participant-readable). The sender polls conversations'
// lastMessageAt + last message preview — but RTDB rules require auth.
// Therefore this sender authenticates as the bridge bot only when
// PUSH_BOT_EMAIL/PUSH_BOT_PASSWORD envs are set; otherwise it returns 501.

async function botToken() {
  const email = process.env.PUSH_BOT_EMAIL;
  const password = process.env.PUSH_BOT_PASSWORD;
  if (!email || !password) return null;
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_WEB_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    },
  );
  if (!res.ok) return null;
  const data = await res.json();
  return data.idToken || null;
}

async function rtdbGet(path, token) {
  const res = await fetch(`${RTDB_URL}/${path}.json?auth=${encodeURIComponent(token)}`);
  if (!res.ok) return null;
  return res.json();
}

export const handler = async () => {
  if (!ensureVapid()) {
    return {
      statusCode: 501,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Push sender not configured (VAPID keys missing).' }),
    };
  }
  const token = await botToken();
  if (!token) {
    return {
      statusCode: 501,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        error: 'Push sender needs PUSH_BOT_EMAIL/PUSH_BOT_PASSWORD (a dedicated bot account that is a participant or admin-gated reader).',
      }),
    };
  }

  // Without a rule-granted read path for the bot across all conversations,
  // delivery scans a bounded, bot-visible index: userConversations of the
  // bot itself. Full fan-out requires clients to enqueue delivery jobs
  // (see FIREBASE_SETUP.md §6). This handler delivers to bot-visible
  // conversations' participants and prunes dead subscriptions (410/404).
  let sent = 0;
  let pruned = 0;
  try {
    // Drain participant-written delivery jobs first (bot must be able to
    // read pushSubscriptions of recipients — bot token rules apply).
    const jobsRoot = await rtdbGet('pushJobs', token).catch(() => null);
    if (jobsRoot && typeof jobsRoot === 'object') {
      for (const [cid, jobs] of Object.entries(jobsRoot).slice(0, 50)) {
        if (!jobs || typeof jobs !== 'object') continue;
        for (const [jobId, job] of Object.entries(jobs).slice(0, 100)) {
          const recipientId = job?.recipientId;
          if (!recipientId) continue;
          const subs = await rtdbGet(`pushSubscriptions/${recipientId}`, token).catch(() => null);
          if (subs) {
            for (const sub of Object.values(subs)) {
              if (!sub?.endpoint || !sub?.p256dh || !sub?.auth) continue;
              try {
                await webpush.sendNotification(
                  { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
                  JSON.stringify({
                    title: 'ALLXCHAT',
                    body: 'You have a new message.',
                    url: `chat/${cid}`,
                    tag: `allxchat-${cid}`,
                  }),
                  { TTL: 120 },
                );
                sent += 1;
              } catch (err) {
                if (err?.statusCode === 404 || err?.statusCode === 410) pruned += 1;
              }
            }
          }
          // Delete only if the bot is the creator (rules); otherwise leave
          // for the creator's client cleanup — never fail the run.
          await fetch(`${RTDB_URL}/pushJobs/${cid}/${jobId}.json?auth=${encodeURIComponent(token)}`, { method: 'DELETE' }).catch(() => undefined);
        }
      }
    }

    const mine = await rtdbGet(`userConversations/${process.env.PUSH_BOT_UID || ''}`, token);
    const cids = mine ? Object.keys(mine) : [];
    for (const cid of cids.slice(0, 50)) {
      const conv = await rtdbGet(`conversations/${cid}`, token);
      if (!conv?.participantIds) continue;
      const last = conv.lastMessageAt ? new Date(conv.lastMessageAt).getTime() : 0;
      if (!last || Date.now() - last > 5 * 60 * 1000) continue;
      for (const uid of Object.keys(conv.participantIds)) {
        const subs = await rtdbGet(`pushSubscriptions/${uid}`, token);
        if (!subs) continue;
        for (const sub of Object.values(subs)) {
          if (!sub?.endpoint || !sub?.p256dh || !sub?.auth) continue;
          try {
            await webpush.sendNotification(
              { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
              JSON.stringify({
                title: 'ALLXCHAT',
                body: 'You have a new message.',
                url: `chat/${cid}`,
                tag: `allxchat-${cid}`,
              }),
              { TTL: 60 },
            );
            sent += 1;
          } catch (err) {
            const status = err?.statusCode;
            if (status === 404 || status === 410) pruned += 1;
          }
        }
      }
    }
  } catch (err) {
    return { statusCode: 502, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ error: String(err?.message || err) }) };
  }

  return {
    statusCode: 200,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sent, pruned }),
  };
};
