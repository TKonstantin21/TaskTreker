import { parseQueue, serializeQueue, type OfflineOp } from "./offline-queue";

/** Ключ localStorage, под которым живёт очередь офлайн-изменений. */
export const OFFLINE_QUEUE_KEY = "tt-offline-queue";

/**
 * Возвращает localStorage, если он доступен. В приватном режиме и на сервере
 * обращение может бросить или отсутствовать — тогда очередь работает только
 * в памяти до перезагрузки, но не ломает приложение.
 */
function safeStorage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Читает очередь; повреждённое хранилище трактуется как пустая очередь. */
export function readQueue(storage: Storage | null = safeStorage()): OfflineOp[] {
  if (!storage) return [];
  try {
    return parseQueue(storage.getItem(OFFLINE_QUEUE_KEY));
  } catch {
    return [];
  }
}

/** Записывает очередь; пустая очередь удаляет ключ, чтобы не мусорить. */
export function writeQueue(queue: OfflineOp[], storage: Storage | null = safeStorage()): void {
  if (!storage) return;
  try {
    if (queue.length === 0) storage.removeItem(OFFLINE_QUEUE_KEY);
    else storage.setItem(OFFLINE_QUEUE_KEY, serializeQueue(queue));
  } catch {
    // Переполнение хранилища или запрет записи: очередь живёт до перезагрузки.
  }
}
