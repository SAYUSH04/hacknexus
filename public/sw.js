/* HackNexus service worker: install-to-home-screen, weak Wi-Fi resilience, and push alerts. */
const VERSION = "v1";
// Raise this when a file in /icons changes, or installed phones keep the old one. Pages keep theirs: device.ts clears it by name.
const STATIC_CACHE = "hnx-static-v2";
const PAGE_CACHE = `hnx-pages-${VERSION}`;
const OFFLINE_URL = "/offline";
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/icons/icon-512.png"];
// Pages worth keeping for a flaky connection. Everything else is network-only.
const CACHEABLE_PAGES = ["/dashboard", "/judge", "/volunteer", "/mentor", "/my", "/teams", "/hackathons", "/notifications"];
const NETWORK_TIMEOUT_MS = 6000;

// Also keep the scripts and styles the offline page needs, so its buttons work with no connection.
async function precache() {
  const cache = await caches.open(STATIC_CACHE);
  await cache.addAll(PRECACHE);
  try {
    const html = await (await cache.match(OFFLINE_URL)).text();
    const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]))];
    await Promise.all(assets.map((a) => cache.add(a).catch(() => {})));
  } catch {
    /* the page itself is cached; scripts are a bonus */
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("hnx-") && k !== STATIC_CACHE && k !== PAGE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Sign-out (or a different person signing in) wipes cached pages from this device.
self.addEventListener("message", (event) => {
  if (event.origin && event.origin !== self.location.origin) return;
  if (event.data && event.data.type === "clear-user-data") event.waitUntil(caches.delete(PAGE_CACHE));
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // Build assets have content hashes in their names, so they never change.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/cursors/")) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(STATIC_CACHE).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
    return;
  }

  if (req.mode !== "navigate") return;
  const cacheable = CACHEABLE_PAGES.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`));
  event.respondWith(
    (async () => {
      try {
        const res = await withTimeout(fetch(req), cacheable ? NETWORK_TIMEOUT_MS : 30000);
        if (cacheable && res.ok && !res.redirected && res.type === "basic") {
          const copy = res.clone();
          caches.open(PAGE_CACHE).then((c) => c.put(url.pathname + url.search, copy));
        }
        return res;
      } catch {
        if (cacheable) {
          const hit = await caches.open(PAGE_CACHE).then((c) => c.match(url.pathname + url.search));
          if (hit) return hit;
        }
        // The network may still answer after the timeout; give it one more try before the offline page.
        try {
          return await fetch(req);
        } catch {
          return (await caches.match(OFFLINE_URL)) || new Response("You are offline.", { status: 503, headers: { "Content-Type": "text/plain" } });
        }
      }
    })(),
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: "HackNexus", body: event.data ? event.data.text() : "" }; }
  const title = data.title || "HackNexus";
  const urgent = !!data.urgent;
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: data.tag || (urgent ? "hnx-urgent" : undefined),
      renotify: urgent,
      requireInteraction: urgent,
      vibrate: urgent ? [400, 120, 400, 120, 800] : [120],
      data: { link: typeof data.link === "string" && data.link.startsWith("/") ? data.link : "/dashboard" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.link) || "/dashboard", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) {
          c.navigate(target).catch(() => {});
          return c.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
