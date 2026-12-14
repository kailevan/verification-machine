// Keeps the whole machine on this computer (14 Dec, Kai: no lag in the installed Chrome app).
// - On first visit every file is downloaded once (face model, fonts, faces, code).
// - The big files that never change (vendor/, assets/) always come from this computer: instant.
// - The code (html, js, css) is checked online first so a fix pushed to GitHub arrives with Cmd+R;
//   if the internet is down the saved copy is used, so the machine still runs.
const CACHE = "vm-2";
const FILES = [
  "./", "index.html", "machine.html", "test.html",
  "css/style.css", "css/v2.css", "css/v3.css",
  "js/main.js", "js/receipt.js", "js/sound.js", "js/intro.js", "js/dump.js", "js/grain.js", "js/keystrokes.js",
  "vendor/fonts/fonts.css",
  "vendor/fonts/IBMPlexMono-400-latin.woff2", "vendor/fonts/IBMPlexMono-400-latin-ext.woff2",
  "vendor/fonts/IBMPlexMono-500-latin.woff2", "vendor/fonts/IBMPlexMono-500-latin-ext.woff2",
  "vendor/fonts/PressStart2P-400-latin.woff2", "vendor/fonts/PressStart2P-400-latin-ext.woff2",
  "vendor/mediapipe/vision_bundle.mjs", "vendor/mediapipe/face_landmarker.task",
  "vendor/mediapipe/wasm/vision_wasm_internal.js", "vendor/mediapipe/wasm/vision_wasm_internal.wasm",
  ...[1, 2, 3, 4, 6, 7, 8, 9].map((n) => `assets/faces/f${n}.png`),
];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map((f) => c.add(f).catch(() => {})))));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

const STATIC = /\/(vendor|assets)\//;

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (STATIC.test(url.pathname)) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return r;
    })));
    return;
  }
  e.respondWith(fetch(req.url, { cache: "no-cache" }).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return r;
  }).catch(() => caches.match(req, { ignoreSearch: true })));
});
