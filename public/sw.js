const API_PREFIXES = [
  "/api/",
  "/auth/v1/",
  "/rest/v1/",
  "/storage/v1/",
  "/functions/v1/",
  "/graphql/v1/",
];

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (API_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return;

  const isAppCode =
    request.mode === "navigate" ||
    request.destination === "script" ||
    request.destination === "style" ||
    [".html", ".htm", ".js", ".mjs", ".css"].some((extension) => url.pathname.toLowerCase().endsWith(extension));

  if (!isAppCode) return;

  // Network-only (network-first without a stale cache fallback): each navigation
  // and app-code request sees the current Vercel deployment immediately.
  event.respondWith(fetch(request, { cache: "no-store" }));
});

self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = {}; }
  const title = typeof payload.title === "string" ? payload.title : "Daily Evaluation reminder";
  const body = typeof payload.body === "string" ? payload.body : "You still have teammate ratings to complete today.";
  const tag = typeof payload.tag === "string" ? payload.tag : "peer-evolution-reminder";
  const url = typeof payload.url === "string" && payload.url.startsWith("/") ? payload.url : "/";
  event.waitUntil(self.registration.showNotification(title, {
    body,
    tag,
    renotify: false,
    data: { url },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const requested = event.notification.data && typeof event.notification.data.url === "string"
    ? event.notification.data.url
    : "/";
  const target = new URL(requested, self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
    const existing = clients.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) {
      await existing.focus();
      if ("navigate" in existing) await existing.navigate(target);
      return;
    }
    await self.clients.openWindow(target);
  }));
});
