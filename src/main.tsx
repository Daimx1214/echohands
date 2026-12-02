import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Latin subsets only: the app is English-only, and the full packages pull
// every subset (cyrillic, greek, vietnamese, …) into the offline precache.
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/sora/latin-600.css';
import '@fontsource/sora/latin-700.css';
import '@fontsource/sora/latin-800.css';
import './index.css';
import App from './App.tsx';
import { applyTheme } from './app/store';
import { loadPrefs } from './lib/storage/prefs';

// Apply the saved theme before first paint so there is no flash.
applyTheme(loadPrefs().theme);

// PWA: register the precaching service worker in production builds only.
// Update flow: when a newer build's worker takes control, reload once so
// returning visitors never stay stuck on a stale cached version. Also poll
// for updates every minute and whenever the tab becomes visible again.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || refreshing) return;
    refreshing = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        const check = () => {
          reg.update().catch(() => {
            // Offline or transient failure; the next check will retry.
          });
        };
        window.setInterval(check, 60_000);
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) check();
        });
      })
      .catch(() => {
        // Offline support is a progressive enhancement; the app still runs.
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
