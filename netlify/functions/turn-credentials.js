// Netlify Function: TURN credential issuer (hardened).
// Returns TURN server configuration to AUTHENTICATED callers only.
// Credentials live in Netlify server env vars (TURN_URL, TURN_USERNAME,
// TURN_CREDENTIAL) — never in the client bundle or VITE_* variables.
// If no TURN server is configured, returns STUN-only config so calls still
// work on unrestricted networks (STUN-only does not guarantee connectivity
// across restrictive/symmetric NATs — see WEBRTC_ARCHITECTURE.md).

const ALLOWED_ORIGINS = new Set([
  'https://allxchat.netlify.app',
  'https://allxchat-12a8b.web.app',
  'https://allxchat-12a8b.firebaseapp.com',
  'https://aaruto347.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

const FIREBASE_WEB_API_KEY = 'AIzaSyAxuFQi5bSJ-viRUMGmmz9L1jUoEd3MpKw';

function corsHeaders(origin) {
  const headers = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
  if (ALLOWED_ORIGINS.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

async function verifyFirebaseToken(idToken) {
  if (!idToken || typeof idToken !== 'string') return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_WEB_API_KEY}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }) },
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data?.users?.[0]?.localId || null;
  } catch {
    return null;
  }
}

exports.handler = async (event) => {
  const origin = (event.headers || {}).origin || '';
  const cors = corsHeaders(origin);

  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: cors, body: JSON.stringify({ error: 'Method not allowed' }) };
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return { statusCode: 403, headers: cors, body: JSON.stringify({ error: 'Origin not allowed.' }) };
  }

  let payload;
  try { payload = JSON.parse(event.body || '{}'); } catch {
    return { statusCode: 400, headers: cors, body: JSON.stringify({ error: 'Invalid JSON body.' }) };
  }

  const uid = await verifyFirebaseToken(payload.idToken);
  if (!uid) return { statusCode: 401, headers: cors, body: JSON.stringify({ error: 'Unauthenticated.' }) };

  const turnUrlRaw = (process.env.TURN_URL || '').trim();
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ];

  if (turnUrlRaw) {
    const username = (process.env.TURN_USERNAME || '').trim() || undefined;
    const credential = (process.env.TURN_CREDENTIAL || '').trim() || undefined;
    turnUrlRaw
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean)
      .forEach((u) => {
        iceServers.push({ urls: u, username, credential });
      });
  }

  return {
    statusCode: 200,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify({ iceServers, turnConfigured: Boolean(turnUrlRaw) }),
  };
};
