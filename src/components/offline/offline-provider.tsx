"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast";
import { actionAddComment, actionMoveIssueToNeighbours, actionQuickAdd } from "@/app/actions";
import { actionSetIssueSprint } from "@/app/actions/stage3";
import {
  createOpId,
  enqueue,
  opLabel,
  pendingCount,
  removeOp,
  type CommentOpInput,
  type CreateOpInput,
  type MoveOpInput,
  type OfflineOp,
  type SprintOpInput,
} from "@/lib/offline-queue";
import { readQueue, writeQueue } from "@/lib/offline-store";

/**
 * Офлайн-очередь изменений доски (SPEC, этап 4: PWA).
 *
 * Провайдер хранит отложенные мутации, показывает их число странице и
 * воспроизводит через Server Actions, как только появляется сеть. Пока идёт
 * публикация, повторный запуск не стартует; сбой сети прерывает прогон и
 * оставляет остаток в очереди до следующей попытки.
 */
type OfflineContextValue = {
  /** Есть ли соединение (по `navigator.onLine`). */
  online: boolean;
  /** Сколько изменений ещё не отправлено. */
  pending: number;
  enqueueMove: (input: MoveOpInput) => void;
  enqueueSprint: (input: SprintOpInput) => void;
  enqueueCreate: (input: CreateOpInput) => void;
  enqueueComment: (input: CommentOpInput) => void;
  /** Пытается отправить очередь; сам решает, стоит ли это делать сейчас. */
  flush: () => Promise<void>;
};

const OfflineContext = React.createContext<OfflineContextValue | null>(null);

export function useOfflineQueue(): OfflineContextValue {
  const ctx = React.useContext(OfflineContext);
  if (!ctx) throw new Error("useOfflineQueue используется вне OfflineProvider");
  return ctx;
}

type ReplayResult =
  | { status: "ok" }
  | { status: "permanent"; error: string }
  | { status: "transient" };

/**
 * Одна попытка воспроизвести операцию. Ошибка валидации/конфликта с сервера
 * постоянная (повтор не поможет), а исключение транспорта — временная: сеть
 * могла пропасть между проверкой и вызовом.
 */
async function replay(op: OfflineOp): Promise<ReplayResult> {
  try {
    if (op.kind === "move") {
      const result = await actionMoveIssueToNeighbours(op.issueKey, op.status, op.beforeId, op.afterId);
      return result.ok ? { status: "ok" } : { status: "permanent", error: result.error };
    }
    if (op.kind === "sprint") {
      const result = await actionSetIssueSprint(op.issueKey, op.sprintId);
      return result.ok ? { status: "ok" } : { status: "permanent", error: result.error };
    }
    if (op.kind === "comment") {
      const result = await actionAddComment(op.issueKey, op.body);
      return result.ok ? { status: "ok" } : { status: "permanent", error: result.error };
    }
    const result = await actionQuickAdd({ input: op.input, projectId: op.projectId });
    return result.ok ? { status: "ok" } : { status: "permanent", error: result.error };
  } catch {
    return { status: "transient" };
  }
}

/** Просит service worker о фоновой синхронизации, если браузер её умеет. */
function requestBackgroundSync() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  const container = navigator.serviceWorker;
  // Без активного SW просить sync бессмысленно: сообщение некому доставить.
  if (!container.controller) return;
  container.ready
    .then((registration) => {
      const sync = (registration as ServiceWorkerRegistration & {
        sync?: { register: (tag: string) => Promise<void> };
      }).sync;
      return sync?.register("tt-sync");
    })
    .catch(() => {
      // Фоновая синхронизация опциональна: очередь отправит сама страница.
    });
}

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const toast = useToast();
  const router = useRouter();
  const [queue, setQueue] = React.useState<OfflineOp[]>([]);
  const [online, setOnline] = React.useState(true);

  const queueRef = React.useRef<OfflineOp[]>([]);
  const flushing = React.useRef(false);

  const update = React.useCallback((next: OfflineOp[]) => {
    queueRef.current = next;
    setQueue(next);
    writeQueue(next);
  }, []);

  // Гидратация из localStorage и текущий статус сети — после монтирования,
  // чтобы серверный HTML и первый клиентский рендер совпадали.
  React.useEffect(() => {
    const stored = readQueue();
    queueRef.current = stored;
    setQueue(stored);
    if (typeof navigator !== "undefined") setOnline(navigator.onLine);
  }, []);

  const add = React.useCallback(
    (op: OfflineOp) => {
      update(enqueue(queueRef.current, op));
      requestBackgroundSync();
    },
    [update],
  );

  const enqueueMove = React.useCallback(
    (input: MoveOpInput) => add({ kind: "move", id: createOpId(), createdAt: Date.now(), ...input }),
    [add],
  );

  const enqueueSprint = React.useCallback(
    (input: SprintOpInput) => add({ kind: "sprint", id: createOpId(), createdAt: Date.now(), ...input }),
    [add],
  );

  const enqueueCreate = React.useCallback(
    (input: CreateOpInput) => add({ kind: "create", id: createOpId(), createdAt: Date.now(), ...input }),
    [add],
  );

  const enqueueComment = React.useCallback(
    (input: CommentOpInput) => add({ kind: "comment", id: createOpId(), createdAt: Date.now(), ...input }),
    [add],
  );

  const flush = React.useCallback(async () => {
    if (flushing.current) return;
    const current = queueRef.current;
    if (current.length === 0) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    flushing.current = true;
    let synced = 0;
    const failures: string[] = [];
    try {
      for (const op of current) {
        const result = await replay(op);
        if (result.status === "transient") break; // сеть пропала — ждём

        // Снимаем по id из «живой» очереди, а не из снимка: пока ждали ответ,
        // пользователь мог успеть добавить ещё изменения — их потерять нельзя.
        const next = removeOp(queueRef.current, op.id);
        if (next.length !== queueRef.current.length) update(next);

        if (result.status === "ok") synced += 1;
        else failures.push(`${opLabel(op)} — ${result.error}`);
      }

      if (synced > 0) {
        toast.push({
          tone: "success",
          title: `Синхронизировано изменений: ${synced}`,
          description: "Офлайн-очередь отправлена.",
        });
        router.refresh();
      }
      if (failures.length > 0) {
        toast.push({
          tone: "error",
          title: "Часть изменений не применилась",
          description: failures.join("; "),
        });
      }
    } finally {
      flushing.current = false;
    }
  }, [toast, router, update]);

  // Реакция на сеть и на сигнал service worker о фоновой синхронизации.
  React.useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      void flush();
    };
    const goOffline = () => setOnline(false);
    const onVisible = () => {
      if (document.visibilityState === "visible") void flush();
    };
    const onMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type === "tt-flush") void flush();
    };

    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    document.addEventListener("visibilitychange", onVisible);
    navigator.serviceWorker?.addEventListener?.("message", onMessage);
    const timer = window.setInterval(() => void flush(), 15000);

    if (typeof navigator !== "undefined" && navigator.onLine && queueRef.current.length > 0) {
      void flush();
    }

    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker?.removeEventListener?.("message", onMessage);
      window.clearInterval(timer);
    };
  }, [flush]);

  const value = React.useMemo<OfflineContextValue>(
    () => ({
      online,
      pending: pendingCount(queue),
      enqueueMove,
      enqueueSprint,
      enqueueCreate,
      enqueueComment,
      flush,
    }),
    [online, queue, enqueueMove, enqueueSprint, enqueueCreate, enqueueComment, flush],
  );

  return <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>;
}
