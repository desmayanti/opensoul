const SHELL_CACHE = "opensoul-shell-v2";
const IMAGE_CACHE = "opensoul-images-v2";
const OFFLINE_URL = "/offline.html";
const MAX_IMAGE_CACHE_ENTRIES = 40;

// Minimal app-shell precache (never precache every avatar on install)
const PRECACHE_ASSETS = [
  "/",
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-192-maskable.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== IMAGE_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function putImageWithCap(request, response) {
  try {
    const cache = await caches.open(IMAGE_CACHE);
    await cache.put(request, response);
    const keys = await cache.keys();
    if (keys.length > MAX_IMAGE_CACHE_ENTRIES) {
      const overflow = keys.length - MAX_IMAGE_CACHE_ENTRIES;
      await Promise.all(keys.slice(0, overflow).map((k) => cache.delete(k)));
    }
  } catch {
    // Ignore quota errors on low-storage devices
  }
}

function isRuntimeImage(pathname) {
  return pathname.startsWith("/avatars/") || /\.(webp|png|jpg|jpeg|svg|ico)$/i.test(pathname);
}

function isShellStaticAsset(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/icons/") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/icon.svg"
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept or cache live AI streaming, push, cron, or any API endpoints
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/api/push/") ||
    url.pathname.startsWith("/api/cron/")
  ) {
    return;
  }

  // Navigation requests: network-first with dark-crimson offline fallback
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cached = await caches.match(OFFLINE_URL);
        return (
          cached ||
          new Response("Offline — please check your connection.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          })
        );
      })
    );
    return;
  }

  // Avatars & runtime images: cache-first inside capped image cache (max 40 entries)
  if (isRuntimeImage(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok && response.type === "basic") {
              void putImageWithCap(request, response.clone());
            }
            return response;
          })
      )
    );
    return;
  }

  // Core static shell assets: cache-first
  if (isShellStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok && response.type === "basic") {
              const copy = response.clone();
              caches
                .open(SHELL_CACHE)
                .then((cache) => cache.put(request, copy))
                .catch(() => undefined);
            }
            return response;
          })
      )
    );
  }
});

// Web Push: show lockscreen character notification (never cached)
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "Someone sent you a message." };
  }

  const title = typeof payload.title === "string" && payload.title ? payload.title : "OpenSoul";
  const body =
    typeof payload.body === "string" && payload.body
      ? payload.body
      : "Hey, you've been quiet lately.";
  const icon =
    typeof payload.icon === "string" && payload.icon
      ? payload.icon
      : "/icons/icon-192.png";
  const badge =
    typeof payload.badge === "string" && payload.badge
      ? payload.badge
      : "/icons/icon-192.png";
  const url =
    typeof payload.url === "string" && payload.url.startsWith("/")
      ? payload.url
      : "/chats";
  const tag =
    typeof payload.tag === "string" && payload.tag
      ? payload.tag
      : "opensoul-proactive";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge,
      tag,
      renotify: true,
      data: { url },
    })
  );
});

// Notification click: focus existing OpenSoul tab & navigate, or open a new window
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    event.notification?.data?.url &&
    typeof event.notification.data.url === "string" &&
    event.notification.data.url.startsWith("/")
      ? event.notification.data.url
      : "/chats";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if ("focus" in client) {
            if ("navigate" in client) {
              return client.navigate(targetUrl).then(() => client.focus());
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
