import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

function registerServiceWorkerUpdates() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    let hasController = Boolean(navigator.serviceWorker.controller);
    let isReloading = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hasController) {
        hasController = true;
        return;
      }
      if (isReloading) return;
      isReloading = true;
      window.location.reload();
    });

    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        const checkForUpdates = () => {
          if (navigator.onLine) {
            registration.update().catch(() => {});
          }
        };

        // Check immediately on app startup
        checkForUpdates();

        // Check whenever the installed app returns to foreground
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkForUpdates();
          }
        });

        window.addEventListener('focus', checkForUpdates);
        window.addEventListener('online', checkForUpdates);
      })
      .catch(() => {
        // Ignore registration errors on unsupported WebView contexts
      });
  });
}

registerServiceWorkerUpdates();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

