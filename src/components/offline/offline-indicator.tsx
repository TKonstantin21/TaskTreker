"use client";

import * as React from "react";
import { CloudOff, Loader2, RefreshCw } from "lucide-react";
import { useOfflineQueue } from "@/components/offline/offline-provider";
import { cn } from "@/lib/utils";

/**
 * Полоса состояния офлайн-очереди (SPEC, этап 4: PWA).
 *
 * Показывается только когда есть что сообщить: нет сети либо в очереди
 * остались изменения. В остальных случаях не занимает места.
 */
export function OfflineIndicator() {
  const { online, pending, flush } = useOfflineQueue();
  const [busy, setBusy] = React.useState(false);

  if (online && pending === 0) return null;

  const retry = async () => {
    setBusy(true);
    await flush();
    setBusy(false);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex items-center gap-2 border-b border-border px-3 py-1.5 text-xs",
        online ? "bg-accent/10 text-foreground" : "bg-surface-2 text-muted-foreground",
      )}
    >
      {online ? (
        <Loader2 size={13} className={cn("shrink-0", busy && "animate-spin")} aria-hidden />
      ) : (
        <CloudOff size={13} className="shrink-0" aria-hidden />
      )}
      {online ? (
        <span className="min-w-0 flex-1">
          Синхронизирую изменения: {pending}. Это займёт пару секунд.
        </span>
      ) : (
        <span className="min-w-0 flex-1">
          Нет сети. Изменений сохранено: {pending}. Они отправятся при подключении.
        </span>
      )}
      {online && pending > 0 ? (
        <button
          type="button"
          onClick={retry}
          disabled={busy}
          className="inline-flex shrink-0 items-center gap-1 rounded border border-border px-1.5 py-0.5 font-medium hover:bg-surface-2 disabled:opacity-60"
        >
          <RefreshCw size={11} className={cn(busy && "animate-spin")} aria-hidden />
          Повторить
        </button>
      ) : null}
    </div>
  );
}
