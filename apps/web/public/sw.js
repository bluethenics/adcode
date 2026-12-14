const CACHE_NAME = "adcode-remote-pwa-v1";
const STATIC_ASSETS = [
  "/remote-manifest.webmanifest",
  "/manifest.webmanifest",
  "/icon-192x192.png",
  "/icon-512x512.png",
  "/apple-touch-icon.png",
  "/favicon-32x32.png",
  "/adcode-logo.webp",
];

const BYPASS_PREFIXES = [
  "/api/",
  "/ws",
  "/oauth",
  "/.well-known/",
  "/@vite",
  "/@fs",
  "/@react-refresh",
  "/src/",
  "/node_modules/",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (BYPASS_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match("/remote");
        if (cached) return cached;
        return new Response(
          `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>ADCode Remote — Offline</title>
  <style>
    body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#09090b;color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,system-ui,sans-serif;padding:24px;text-align:center}
    .card{max-width:320px;padding:24px;border-radius:20px;background:#18181b;border:1px solid rgba(255,255,255,.08)}
    h1{margin:0 0 8px;font-size:17px;font-weight:600}
    p{margin:0 0 18px;font-size:13px;line-height:1.5;color:#a1a1aa}
    button{appearance:none;border:0;border-radius:12px;background:#f4f4f5;color:#09090b;font:600 13px/1 system-ui;padding:12px 18px;cursor:pointer}
  </style>
</head>
<body>
  <div class="card">
    <h1>Connection lost</h1>
    <p>ADCode Remote can't reach your host right now. Check Wi-Fi, Tailscale, or your tunnel and retry.</p>
    <button onclick="location.reload()">Reconnect</button>
  </div>
</body>
</html>`,
          { headers: { "Content-Type": "text/html; charset=utf-8" } },
        );
      }),
    );
    return;
  }

  if (STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});
