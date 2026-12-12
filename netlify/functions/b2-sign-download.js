// Netlify Function: Backblaze B2 download authorization (hardened).
// Verifies Firebase ID token + conversation membership, then mints a short-lived
// download authorization for the requested object key.

const ALLOWED_ORIGINS = new Set([
  'https://allxchat.netlify.app',
  'https://allxchat-12a8b.web.app',
  'https://allxchat-12a8b.firebaseapp.com',
  'https://aaruto347.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

const RTDB_URL = 'https://allxchat-12a8b-default-rtdb.asia-southeast1.firebasedatabase.app';
const FIREBASE_WEB_API_KEY = 'AIzaSyAxuFQi5bSJ-viRUMGmmz9L1jUoEd3MpKw';

const hits = new Map();
function isRateLimited(ip) {
  const now = Date.now();
  const windowStart = now - 60_000;
  const list = (hits.get(ip) || []).filter((t) => t > windowStart);
  if (list.length >= 120) return true;
  list.push(now);
  hits.set(ip, list);
  return false;
}

let b2Auth = null;
async function authorizeB2() {
  if (b2Auth && b2Auth.expiresAt > Date.now()) return b2Auth;
  const keyId = process.env.B2_KEY_ID;
  const appKey = process.env.B2_APP_KEY;
  if (!keyId || !appKey) throw new Error('B2_KEY_ID / B2_APP_KEY not configured on the server.');
  const basic = Buffer.from(`${keyId}:${appKey}`).toString('base64');
  const res = await fetch('https://api.backblazeb2.com/b2api/v2/b2_authorize_account', {
    headers: { Authorization: `Basic ${basic}` },
  });
  if (!res.ok) throw new Error(`B2 authorize failed: ${res.status}`);
  const data = await res.json();
  b2Auth = {
    authToken: data.authorizationToken,
    apiUrl: data.apiUrl,
    downloadUrl: data.downloadUrl,
    s3ApiUrl: data.s3ApiUrl,
    accountId: data.accountId,
    expiresAt: Date.now() + 23 * 60 * 60 * 1000,
  };
  return b2Auth;
}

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

// Derive conversationId from an object key of shape allxchat/<cid>/<uid>/<ts>-<name>.
function conversationFromKey(key) {
  const parts = String(key || '').split('/');
  return parts.length >= 2 && parts[0] === 'allxchat' ? parts[1] : null;
}

async function checkMembership(idToken, uid, conversationId) {
  if (!idToken || !uid || !conversationId) return false;
  try {
    const url = `${RTDB_URL}/conversations/${encodeURIComponent(conversationId)}.json?auth=${encodeURIComponent(idToken)}`;
    const res = await fetch(url);
    if (!res.ok) return false;
    const data = await res.json();
    if (!data || typeof data !== 'object') return false;
    return data.participantIds?.[uid] === true;
  } catch {
    return false;
  }
}

const crypto = require('crypto');

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

// AWS SigV4 presigned URL for the B2 S3-compatible API (host-only signing).
function presignS3Url({ method, endpoint, bucket, key, accessKey, secretKey, expiresSec = 300, query = {} }) {
  const host = new URL(endpoint).host;
  const regionMatch = host.match(/s3\.([^.]+)\.backblazeb2\.com/);
  const region = regionMatch ? regionMatch[1] : 'us-west-001';
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const canonicalUri = '/' + bucket + '/' + key.split('/').map(encodeURIComponent).join('/');
  const params = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKey}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresSec),
    'X-Amz-SignedHeaders': 'host',
    ...query,
  };
  const canonicalQuery = Object.keys(params)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`)
    .join('&');
  const canonicalRequest = [method, canonicalUri, canonicalQuery, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');
  const kDate = hmac('AWS4' + secretKey, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  return `${endpoint.replace(/\/$/, '')}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

exports.handler = async (event) => {
  const origin = (event.headers || {}).origin || '';
  const cors = corsHeaders(origin);

  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: cors, body: JSON.stringify({ error: 'Method not allowed' }) };
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return { statusCode: 403, headers: cors, body: JSON.stringify({ error: 'Origin not allowed.' }) };
  }

  const ip = String((event.headers || {})['x-forwarded-for'] || event.headers?.['client-ip'] || 'unknown').split(',')[0].trim();
  if (isRateLimited(ip)) return { statusCode: 429, headers: cors, body: JSON.stringify({ error: 'Too many requests.' }) };

  let payload;
  try { payload = JSON.parse(event.body || '{}'); } catch {
    return { statusCode: 400, headers: cors, body: JSON.stringify({ error: 'Invalid JSON body.' }) };
  }

  const idToken = payload.idToken;
  const uid = await verifyFirebaseToken(idToken);
  if (!uid) return { statusCode: 401, headers: cors, body: JSON.stringify({ error: 'Unauthenticated.' }) };

  const objectKey = String(payload.objectKey || '');
  if (!objectKey || objectKey.includes('..') || objectKey.startsWith('/')) {
    return { statusCode: 400, headers: cors, body: JSON.stringify({ error: 'Invalid objectKey.' }) };
  }

  const conversationId = conversationFromKey(objectKey);
  if (!conversationId) return { statusCode: 400, headers: cors, body: JSON.stringify({ error: 'objectKey missing conversation.' }) };
  const isMember = await checkMembership(idToken, uid, conversationId);
  if (!isMember) return { statusCode: 403, headers: cors, body: JSON.stringify({ error: 'Not a conversation participant.' }) };

  const INLINE_SAFE_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'mp4', 'mov', 'webm', 'mp3', 'wav', 'ogg', 'm4a', 'aac', 'pdf', 'txt', 'csv']);
  const requestedName = String(payload.fileName || objectKey.split('/').pop() || 'file');
  const extGuess = requestedName.toLowerCase().split('.').pop() || '';
  const disposition = payload.disposition === 'inline' && INLINE_SAFE_EXT.has(extGuess) ? 'inline' : 'attachment';
  const fileName = String(payload.fileName || 'file').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);

  let auth;
  try { auth = await authorizeB2(); } catch (e) {
    return { statusCode: 502, headers: cors, body: JSON.stringify({ error: e.message }) };
  }

  const endpoint = auth.s3ApiUrl || process.env.B2_ENDPOINT || 'https://s3.eu-central-003.backblazeb2.com';
  let url;
  try {
    url = presignS3Url({
      method: 'GET',
      endpoint,
      bucket: process.env.B2_BUCKET_NAME,
      key: objectKey,
      accessKey: process.env.B2_KEY_ID,
      secretKey: process.env.B2_APP_KEY,
      expiresSec: 300,
      query: { 'response-content-disposition': `${disposition}; filename="${fileName}"` },
    });
  } catch (e) {
    return { statusCode: 502, headers: cors, body: JSON.stringify({ error: e.message }) };
  }

  return {
    statusCode: 200,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify({ url, objectKey, disposition, fileName, expiresInSeconds: 300 }),
  };
};
