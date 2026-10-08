/* Service worker TaskTreker (SPEC, этап 4): кэш статики и офлайн-просмотр
 * посещённых страниц. Записи офлайн не очередьются — изменения требуют сети
 * (см. KNOWN_ISSUES). Версия в имени кэша: bump при изменениях sw. */
const VERSION = "tt-v1";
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
