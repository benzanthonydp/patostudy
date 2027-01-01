/* PatoStudy web copy (iPhone and iPad home screen app, also any browser). Template: tools/11-16-2026-build-web.py fills in
   @@SHELL@@ (patostudy-<version>-<fingerprint of index.html>, so every new page is a new cache), @@SLIDES@@
   (patostudy-slides-<fingerprint of slide picture files>), and @@GUIDES@@ (patostudy-guides-<fingerprint of hashed guides>).
   This file only touches Cache Storage. It never reads or writes localStorage or IndexedDB, so saved progress is never affected.

   Contract (the Profile "App update" card relies on it):
   - install: precache the app shell (index.html, manifest, icons). NO skipWaiting here: the new worker waits.
   - message {type:"SKIP_WAITING"}: self.skipWaiting(). The page sends it only when the student taps "Update now".
   - activate: delete every other patostudy-* cache, then clients.claim() (the page then gets "controllerchange" and reloads).
   - version.json, .apk, and pato.bin are never cached or intercepted (always go directly to the network).
   - slides/ and guides/ are cached on demand (cache first, stored on HTTP 200). */
const PREFIX = "patostudy-";
const SHELL = "patostudy-7.3.0-a53e8461e1";
const SLIDES = "patostudy-slides-7a7f8810cd";
const GUIDES = "patostudy-guides-1b7a58a6e5";
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./apple-touch-icon.png", "./icon-192.png", "./icon-512.png"];
const SLIDE_PATH = new URL("slides/", self.registration.scope).pathname;
const GUIDE_PATH = new URL("guides/", self.registration.scope).pathname;

self.addEventListener("install", e => {
  /* no skipWaiting here: the page tells the worker when (Update now) */
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== SHELL && k !== SLIDES && k !== GUIDES).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", e => {
  if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting();
});

function cacheFirst(cacheName, req) {
  return caches.open(cacheName).then(c =>
    c.match(req).then(hit => {
      if (hit) return hit;
      return fetch(req).then(res => {
        if (res && res.status === 200) c.put(req, res.clone());
        return res;
      });
    })
  );
}

self.addEventListener("fetch", e => {
  const r = e.request;
  const u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== self.location.origin) return; /* fonts and other sites go straight to the network */
  if (u.pathname.endsWith("/version.json")) return; /* "Check for update" must always ask the server, never the cache */
  if (u.pathname.endsWith(".apk") || u.pathname.endsWith("/pato.bin")) return; /* Android APK and OTA payload always come from the server */
  if (/\/(?:video|voice\d*)\//.test(u.pathname)) return; /* tutorial videos and voice tracks bypass the service worker */
  if (u.pathname.startsWith(SLIDE_PATH)) {
    e.respondWith(cacheFirst(SLIDES, r));
    return;
  }
  if (u.pathname.startsWith(GUIDE_PATH)) {
    e.respondWith(cacheFirst(GUIDES, r));
    return;
  }
  e.respondWith(
    caches.open(SHELL).then(c =>
      c.match(r, { ignoreSearch: true }).then(hit => {
        if (hit) return hit;
        /* 6.5: the ECG strips (ecg-hd/, ecg-trace/, about 3 MB) are kept in the shell cache the first time they load, so they work offline */
        const ecg = /\/ecg-(hd|trace)\//.test(u.pathname);
        return fetch(r).then(res => {
          if (ecg && res && res.status === 200) c.put(r, res.clone());
          return res;
        }).catch(() => (r.mode === "navigate" ? c.match("./index.html") : Response.error()));
      })
    )
  );
});
