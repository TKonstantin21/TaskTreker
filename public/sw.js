/* Service worker TaskTreker (SPEC, этап 4): кэш статики, офлайн-просмотр
 * посещённых страниц и фоновая синхронизация очереди изменений. Сами
 * операции воспроизводит страница (Server Actions), поэтому SW по событию
 * `sync` лишь будит открытые вкладки сообщением `tt-flush`. Версия в имени
 * кэша: bump при изменениях sw и претешированных файлов (манифест обновляется
 * без бампа — он хранится network-first). */
const VERSION = "tt-v3";
const STATIC_CACHE = `${VERSION}-static`;
const PAGE_CACHE = `${VERSION}-pages`;

const PRECACHE = [
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/icons/icon-maskable.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(VERSION))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Внешние ресурсы и API не трогаем: офлайн-режим — это просмотр страниц.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request));
    return;
  }

  // Манифест (иконки, ярлыки) обновляется чаще, чем версия sw: cache-first
  // заморозил бы старую иконку до бампа. Офлайн берём сохранённую копию.
  if (url.pathname === "/manifest.webmanifest") {
    event.respondWith(networkFirstAsset(request));
    return;
  }

  event.respondWith(cacheFirst(request));
});

/** Страницы: сеть → сохранить, офлайн → последняя посещённая версия. */
async function networkFirstPage(request) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    const home = await cache.match("/dashboard");
    if (home) return home;
    return new Response(
      "<!doctype html><html lang=\"ru\"><meta charset=\"utf-8\"><title>Офлайн</title>" +
        "<body style=\"font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0\">" +
        "<div style=\"text-align:center\"><h1>Нет сети</h1><p>Повторите попытку — страница откроется из кэша, как только она была посещена.</p></div>" +
        "</body></html>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

/** Статика: кэш first, редкие обновления — при перезаписи кэша версией sw. */
async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

/** Манифест: сеть → обновляем кэш, офлайн → сохранённая копия. */
async function networkFirstAsset(request) {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request, response.clone());
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    return Response.error();
  }
}

/**
 * Фоновая синхронизация (Background Sync): будим открытые вкладки, чтобы
 * страница отправила накопленную офлайн-очередь. Если вкладок нет, очередь
 * останется в localStorage и уйдёт при следующем открытии.
 */
self.addEventListener("sync", (event) => {
  if (event.tag === "tt-sync") {
    event.waitUntil(notifyClients());
  }
});

async function notifyClients() {
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of clients) {
    client.postMessage({ type: "tt-flush" });
  }
}
