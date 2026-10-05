"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/** Контекст тостов + очередь. Клиентский компонент с единственным экземпляром в layout. */
export type ToastTone = "info" | "success" | "error";

export type ToastItem = {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
  /** Необязательное действие отмены (SPEC 7.2.6). */
  action?: { label: string; run: () => void };
};

type ToastApi = {
  push: (toast: Omit<ToastItem, "id"> & { duration?: number }) => string;
  dismiss: (id: string) => void;
};

const ToastContext = React.createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast используется вне ToastProvider");
  return ctx;
}

let counter = 0;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const timers = React.useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const dismiss = React.useCallback((id: string) => {
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = React.useCallback<ToastApi["push"]>(
    (toast) => {
      counter += 1;
      const id = `toast-${counter}`;
      // Ошибки не исчезают сами: пользователь обязан увидеть причину.
      const duration = toast.duration ?? (toast.tone === "error" ? 8000 : 3000);
      const item: ToastItem = { id, title: toast.title, tone: toast.tone };
      if (toast.description) item.description = toast.description;
      if (toast.action) item.action = toast.action;

      setItems((prev) => [...prev.slice(-3), item]);
      if (duration > 0) {
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), duration),
        );
      }
      return id;
    },
    [dismiss],
  );

  React.useEffect(() => {
    const map = timers.current;
    return () => {
      for (const timer of map.values()) clearTimeout(timer);
      map.clear();
    };
  }, []);

  const api = React.useMemo<ToastApi>(() => ({ push, dismiss }), [push, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastViewport items={items} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

const TONE_STYLES: Record<ToastTone, string> = {
  info: "border-border",
  success: "border-success/50",
  error: "border-danger/60",
};

function ToastViewport({
  items,
  onDismiss,
}: {
  items: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
    >
      {items.map((item) => (
        <div
          key={item.id}
          role={item.tone === "error" ? "alert" : "status"}
          className={cn(
            "pointer-events-auto flex items-start gap-3 rounded-lg border bg-surface px-3 py-2.5 shadow-lg animate-fade-in",
            TONE_STYLES[item.tone],
          )}
        >
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{item.title}</p>
            {item.description ? (
              <p className="mt-0.5 break-words text-xs text-muted-foreground">{item.description}</p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {item.action ? (
              <button
                type="button"
                onClick={() => {
                  item.action?.run();
                  onDismiss(item.id);
                }}
                className="rounded px-2 py-1 text-xs font-medium text-accent hover:bg-surface-2"
              >
                {item.action.label}
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Закрыть уведомление"
              onClick={() => onDismiss(item.id)}
              className="rounded px-1.5 py-1 text-xs text-muted-foreground hover:bg-surface-2 hover:text-foreground"
            >
              ✕
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}