// Registers the offline service worker on HTTP(S) origins without interfering
// with active recordings or direct file:// opens.

export function registerServiceWorker({ nav = globalThis.navigator, loc = globalThis.location, win = globalThis.window } = {}) {
  if (!nav || !('serviceWorker' in nav)) return false;
  if (!loc || (loc.protocol !== 'https:' && loc.protocol !== 'http:')) return false;

  const register = () => {
    nav.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).catch(() => {
      // Offline caching is progressive; never block screen capture.
    });
  };

  if (!win || win.document?.readyState === 'complete') register();
  else win.addEventListener('load', register, { once: true });
  return true;
}
