"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { cn, formatMinutes } from "@/lib/utils";
import { estimateState, formatTimerClock } from "@/lib/time";
import { actionAddTimeEntry, actionStartTimer, actionStopTimer } from "@/app/actions/stage3";
import type { TimeEntryDto } from "@/server/services/time-tracking";

/** Изменение таймера, о котором нужно сообщить вызывающей стороне. */
export type TimerChange =
  | { kind: "started"; startedAt: string }
  | { kind: "stopped"; entry: TimeEntryDto };

/**
 * Живые часы таймера: серверный startedAt + локальный тик раз в секунду
 * (SPEC 7.3.2). До монтирования показывает 0:00, чтобы не расходиться
 * с серверным HTML при гидратации.
 */
export function TimerClock({
  startedAt,
  className,
}: {
  startedAt: string;
  className?: string;
}) {
  const [now, setNow] = React.useState<number | null>(null);

  React.useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);

  const seconds =
    now === null ? 0 : Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));

  return (
    <span className={cn("tabular-nums", className)} aria-label="Время таймера">
      {formatTimerClock(seconds)}
    </span>
  );
}

/**
 * «Затрачено / оценено» с порогом перерасхода 25 % (SPEC 7.3.2).
 * compact — короткий формат в часах для карточки доски.
 */
export function SpentEstimate({
  spent,
  estimate,
  compact = false,
  className,
}: {
  spent: number;
  estimate: number | null;
  compact?: boolean;
  className?: string;
}) {
  const state = estimateState(spent, estimate);
  if (spent <= 0 && !estimate) return null;

  const fmt = (minutes: number) =>
    compact ? `${Math.round((minutes / 60) * 10) / 10} ч` : formatMinutes(minutes);
  const text =
    spent > 0 && estimate
      ? `${fmt(spent)} / ${fmt(estimate)}`
      : fmt(spent > 0 ? spent : estimate ?? 0);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1",
        state.overrun && "font-medium text-danger",
        className,
      )}
      title={
        state.overrun
          ? `Перерасход: ${formatMinutes(state.overBy)}`
          : `Затрачено ${formatMinutes(spent)}${estimate ? ` из ${formatMinutes(estimate)}` : ""}`
      }
    >
      {state.overrun ? <AlertTriangle size={11} aria-hidden /> : null}
      {text}
    </span>
  );
}

/**
 * Старт/стоп таймера (SPEC 7.3.2): одна активная сессия, вторая попытка —
 * предложение остановить первую. Прекращает всплытие событий, чтобы кнопка
 * внутри карточки доски не открывала превью и не начинала перетаскивание.
 */
export function TimerButton({
  issueKey,
  running,
  onChanged,
  showLabel = false,
  className,
}: {
  issueKey: string;
  running: boolean;
  onChanged?: (change: TimerChange) => void;
  showLabel?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = React.useState(false);

  const stop = async () => {
    const result = await actionStopTimer();
    if (!result.ok) {
      toast.push({ tone: "error", title: "Таймер не остановлен", description: result.error });
      return;
    }
    toast.push({
      tone: "success",
      title: `${result.data.issueKey}: ${formatMinutes(result.data.minutes)}`,
      description: "Таймер остановлен, время записано",
    });
    onChanged?.({ kind: "stopped", entry: result.data });
    router.refresh();
  };

  const start = async () => {
    setPending(true);
    try {
      let result = await actionStartTimer(issueKey);

      if (!result.ok && result.code === "CONFLICT" && result.error.startsWith("Таймер уже идёт")) {
        const agreed = window.confirm(
          `${result.error}\n\nОстановить его и запустить таймер здесь?`,
        );
        if (!agreed) return;
        const stopped = await actionStopTimer();
        if (!stopped.ok) {
          toast.push({
            tone: "error",
            title: "Таймер не остановлен",
            description: stopped.error,
          });
          return;
        }
        onChanged?.({ kind: "stopped", entry: stopped.data });
        result = await actionStartTimer(issueKey);
      }

      if (!result.ok) {
        toast.push({ tone: "error", title: "Таймер не запущен", description: result.error });
        return;
      }
      toast.push({ tone: "success", title: `Таймер запущен: ${result.data.issueKey}` });
      onChanged?.({ kind: "started", startedAt: result.data.startedAt });
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  return (
    <Button
      type="button"
      variant={running ? "danger" : "outline"}
      size="sm"
      className={cn("h-7 w-7 p-0", showLabel && "w-auto px-2.5", className)}
      disabled={pending}
      title={running ? "Остановить таймер" : "Запустить таймер"}
      aria-label={running ? `Остановить таймер ${issueKey}` : `Запустить таймер ${issueKey}`}
      onClick={(event) => {
        event.stopPropagation();
        if (running) void stop();
        else void start();
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {running ? <Square size={12} aria-hidden /> : <Play size={12} aria-hidden />}
      {showLabel ? <span className="ml-1">{running ? "Стоп" : "Старт"}</span> : null}
    </Button>
  );
}

/**
 * Подтверждение фактического времени при переводе в DONE (SPEC 7.3.2):
 * останавливает таймер, добавляет недостающие минуты, затем зовёт onConfirm
 * (переход статуса выполняет вызывающая сторона).
 */
export function ConfirmDoneDialog({
  open,
  issueKey,
  spent,
  estimate,
  timerStartedAt,
  onClose,
  onConfirm,
}: {
  open: boolean;
  issueKey: string;
  spent: number;
  estimate: number | null;
  timerStartedAt: string | null;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [minutes, setMinutes] = React.useState("");
  const [pending, setPending] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const elapsed = timerStartedAt
      ? Math.max(1, Math.floor((Date.now() - new Date(timerStartedAt).getTime()) / 60_000))
      : 0;
    setMinutes(String(spent + elapsed));
  }, [open, spent, timerStartedAt]);

  const confirm = async () => {
    const entered = Math.round(Number(minutes));
    if (!Number.isFinite(entered) || entered < 1 || entered > 1440) {
      toast.push({
        tone: "error",
        title: "Некорректное время",
        description: "Введённые минуты должны быть от 1 до 1440",
      });
      return;
    }

    setPending(true);
    try {
      let actual = spent;

      if (timerStartedAt) {
        const stop = await actionStopTimer();
        if (!stop.ok) {
          toast.push({
            tone: "error",
            title: "Таймер не остановлен",
            description: stop.error,
          });
          return;
        }
        actual += stop.data.minutes;
        router.refresh();
      }

      const delta = entered - actual;
      if (delta > 0) {
        const add = await actionAddTimeEntry({
          issueKey,
          minutes: delta,
          note: "Фактическое время (подтверждение при переводе в DONE)",
        });
        if (!add.ok) {
          toast.push({ tone: "error", title: "Время не записано", description: add.error });
          return;
        }
        router.refresh();
      } else if (delta < 0) {
        toast.push({
          tone: "info",
          title: `Уже записано ${formatMinutes(actual)}`,
          description: "Записанное время не уменьшается — оставлено как есть",
        });
      }

      await onConfirm();
      onClose();
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        title="Подтвердите фактическое время"
        description={`Задача ${issueKey} переходит в DONE. Проверьте, сколько времени потрачено.`}
        footer={
          <>
            <Button variant="ghost" onClick={onClose} disabled={pending}>
              Отмена
            </Button>
            <Button variant="primary" onClick={() => void confirm()} disabled={pending}>
              {pending ? "Перевожу…" : "Перевести в DONE"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between rounded-md bg-surface-2 px-3 py-2 text-sm">
            <span className="text-muted-foreground">Записано</span>
            <SpentEstimate spent={spent} estimate={estimate} />
          </div>
          <label className="flex items-center gap-2 text-sm" htmlFor="actual-minutes">
            <span className="w-40 shrink-0 text-muted-foreground">Фактически, мин</span>
            <Input
              id="actual-minutes"
              type="number"
              min={1}
              max={1440}
              value={minutes}
              onChange={(event) => setMinutes(event.target.value)}
              autoFocus
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Текущая сессия таймера будет остановлена, недостающие минуты — дописаны.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
