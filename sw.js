// Minimal service worker: enables "Install app" / "Add to Home Screen".
// It deliberately caches nothing, so every visit loads the newest version of the game.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
