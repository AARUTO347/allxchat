// Secret scan: fails if tracked repo files contain live secrets.
// Ignores placeholder patterns in .env.example and docs.
import { execSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const files = execSync('git ls-files', { cwd: root, encoding: 'utf8' })
  .split('\n')
  .map((f) => f.trim())
  .filter(Boolean)
  // Only scan source/config — binaries and lockfiles can false-positive on random strings.
  .filter((f) => !f.endsWith('.lock') && !f.startsWith('whatsapp-bridge/package-lock'));

// The Firebase *web* API key is public by design (it ships in every client
// bundle); it is allowlisted by exact value. Any OTHER Google API key fails.
const PUBLIC_FIREBASE_WEB_KEY = 'AIzaSyAxuFQi5bSJ-viRUMGmmz9L1jUoEd3MpKw';

const PATTERNS = [
  { name: 'Groq secret key', regex: /gsk_[A-Za-z0-9_-]{20,}/ },
  { name: 'Google API key (non-public)', regex: /AIza[0-9A-Za-z_-]{35}/ },
  { name: 'Vercel token', regex: /vcp_[A-Za-z0-9]{20,}/ },
  { name: 'Netlify token (nfp_)', regex: /nfp_[A-Za-z0-9]{20,}/ },
  { name: 'Firebase PEM private key', regex: /-----BEGIN (RSA )?PRIVATE KEY-----/ },
  { name: 'B2 app key assignment', regex: /B2_APP_KEY\s*=\s*(?!\n|'|"|xxxx)[^\s'"]{12,}/ },
  { name: 'TURN credential assignment', regex: /TURN_CREDENTIAL\s*=\s*[^\s'"]{8,}/ },
  { name: 'generic password/secret assignment', regex: /(PASSWORD|SECRET|PRIVATE_KEY)\s*=\s*['"][^'"]{12,}['"]/ },
  { name: 'GitHub token', regex: /gh[pousr]_[A-Za-z0-9]{30,}/ },
];

const SKIP = [
  '.env.example',
  'whatsapp-bridge/.env.example',
  'README.md',
  'SECURITY.md',
  'docs',
  'gh-pages-export/',
  'gh-pages-allxchat.zip',
];

let hits = 0;
for (const file of files) {
  if (SKIP.some((s) => file.includes(s))) continue;
  const full = join(root, file);
  if (!existsSync(full)) continue;
  let content;
  try {
    content = readFileSync(full, 'utf8');
  } catch {
    continue;
  }
  const scrubbed = content.split(PUBLIC_FIREBASE_WEB_KEY).join('');
  for (const { name, regex } of PATTERNS) {
    if (regex.test(scrubbed)) {
      hits += 1;
      console.error(`SECRET FOUND: ${name} in ${file}`);
    }
  }
}

if (hits === 0) console.log('Secret scan PASS: no live secrets in tracked files');
else {
  console.error(`\n${hits} potential secret(s) found — rotate and remove.`);
  process.exit(1);
}
