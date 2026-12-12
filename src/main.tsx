import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './styles/index.css';
import App from './App';

// GitHub Pages SPA fallback: 404.html bounces deep links to
// /allxchat/?p=<original-path>. Restore the path before the router boots.
try {
  const params = new URLSearchParams(window.location.search);
  const restored = params.get('p');
  if (restored && restored.startsWith('/')) {
    params.delete('p');
    const qs = params.toString();
    const base = import.meta.env.BASE_URL || '/';
    // 404.html may hand back a bare path (/chat/...) that lost the subpath
    // prefix; re-join it under BASE_URL so basename routing matches.
    let target = restored;
    if (base !== '/' && !target.startsWith(base)) {
      target = `${base.replace(/\/$/, '')}${target.startsWith('/') ? target : `/${target}`}`;
    }
    window.history.replaceState(null, '', target + (qs ? `?${qs}` : '') + window.location.hash);
  }
} catch {
  // non-fatal: router will handle the current URL as-is
}

const root = document.getElementById('root');
if (!root) throw new Error('ALLXCHAT root element is missing.');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
