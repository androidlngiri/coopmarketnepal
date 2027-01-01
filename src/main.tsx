import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register PWA service worker with silent automatic updates
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  let reloadingForSw = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadingForSw) return;
    const p = window.location.pathname.toLowerCase();
    const isDynamicShare =
      p.startsWith('/si/') ||
      p.startsWith('/social-impact/') ||
      p.startsWith('/store/') ||
      p.startsWith('/product/');
    const has404Marker = document.documentElement.getAttribute('data-route-404') === '1';
    if (!isDynamicShare && !has404Marker) return;
    try {
      const key = `sb_sw_reload_${window.location.pathname}`;
      if (sessionStorage.getItem(key) === '1') return;
      sessionStorage.setItem(key, '1');
    } catch {
      // Ignore storage restrictions in in-app browsers
    }
    reloadingForSw = true;
    window.location.reload();
  });

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        void registration.update();
        window.setInterval(() => {
          void registration.update();
        }, 60 * 60 * 1000);
      }
    },
  });
}

const rootEl = document.getElementById('root')!;
document.documentElement.classList.remove('js-loading');
document.documentElement.removeAttribute('data-boot-lang');
createRoot(rootEl).render(<App />);
