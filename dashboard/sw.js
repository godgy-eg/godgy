/* GODGY dashboard service worker.
   Purpose: make the dashboard installable and let it open when the network is flaky.
   Rule: it caches the SHELL only. It never caches anything that talks to Supabase,
   because a cached answer is an old answer, and an owner looking at stale numbers
   is worse than an owner looking at an error. */
const CACHE = 'godgy-shell-v1';
const SHELL = ['./index.html', './styles.css', './supabase-js.min.js', './config.js',
               './icon-192.png', './icon-512.png', './manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never touch the API, the auth endpoints or the storage bucket.
  if (url.hostname.endsWith('supabase.co') || url.pathname.startsWith('/auth/') ||
      url.pathname.startsWith('/rest/') || url.pathname.startsWith('/storage/')) {
    return;
  }

  // Same-origin shell: network first, so a deploy is picked up immediately,
  // and the cache is only a fallback for when the network is gone.
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
    );
  }
});
