"use client";

import * as React from "react";

/**
 * Регистрация service worker (SPEC, этап 4: PWA).
 * Только production — в dev SW ломает HMR и кэширует страницы разработки.
 */
export function PwaRegister() {
  React.useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Офлайн-режим опционален — тишина вместо ошибки в консоли.
      });
    };

    if (document.readyState === "complete") {
      register();
      return;
    }
    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
