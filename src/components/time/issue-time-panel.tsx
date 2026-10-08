"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { cn, formatDateTime, formatMinutes, todayISODate } from "@/lib/utils";
import { actionAddTimeEntry, actionDeleteTimeEntry } from "@/app/actions/stage3";
import {
  SpentEstimate,
  TimerButton,
  TimerClock,
  type TimerChange,
} from "@/components/time/time-controls";
import type { TimeEntryDto } from "@/server/services/time-tracking";

/** Патч времени задачи, который применяет вызывающая сторона (IssueDetail). */
export type IssueTimePatch = {
  spentDelta?: number;
  activeTimerStartedAt?: string | null;
};

/**
 * Секция «Время» на странице задачи (SPEC 7.3.2): суммы, таймер, ручной
 * ввод и список записей с удалением. Список синхронизируется с серверными
 * данными после refresh, локальные мутации применяются оптимистично.
 */
export function IssueTimePanel({
  issueKey,
  spent,
  estimate,
  timerStartedAt,
  entries: serverEntries,
  onIssueChange,
}: {
  issueKey: string;
  spent: number;
  estimate: number | null;
  timerStartedAt: string | null;
  entries: TimeEntryDto[];
  onIssueChange: (patch: IssueTimePatch) => void;
}) {
  const router = useRouter();
  const toast = useToast();

  const [entries, setEntries] = React.useState(serverEntries);
  React.useEffect(() => setEntries(serverEntries), [serverEntries]);

  const [date, setDate] = React.useState(todayISODate());
  const [hours, setHours] = React.useState("");
  const [minutes, setMinutes] = React.useState("");
  const [note, setNote] = React.useState("");
  const [pending, setPending] = React.useState(false);

  const handleTimerChange = (change: TimerChange) => {
    if (change.kind === "started") {
      onIssueChange({ activeTimerStartedAt: change.startedAt });
      return;
    }
    if (change.entry.issueKey !== issueKey) return;
    const entry = change.entry;
    setEntries((prev) => [entry, ...prev.filter((item) => item.id !== entry.id)]);
    onIssueChange({ spentDelta: entry.minutes, activeTimerStartedAt: null });
  };

  const submitEntry = async () => {
    if (pending) return;
    const total = (Math.round(Number(hours) || 0) * 60) + Math.round(Number(minutes) || 0);
    if (!Number.isFinite(total) || total < 1 || total > 1440) {
      toast.push({
        tone: "error",
        title: "Некорректное время",
        description: "Укажите от 1 минуты до 24 часов (часы + минуты)",
      });
      return;
    }

    setPending(true);
    const result = await actionAddTimeEntry({
      issueKey,
      minutes: total,
      date,
      note: note.trim() === "" ? null : note.trim(),
    });
    setPending(false);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Время не записано", description: result.error });
      return;
    }
    setEntries((prev) => [result.data, ...prev.filter((item) => item.id !== result.data.id)]);
    setHours("");
    setMinutes("");
    setNote("");
    onIssueChange({ spentDelta: result.data.minutes });
    toast.push({ tone: "success", title: `Записано: ${formatMinutes(result.data.minutes)}` });
    router.refresh();
  };

  const removeEntry = async (entry: TimeEntryDto) => {
    const confirmed = window.confirm(
      `Удалить запись ${formatMinutes(entry.minutes)} от ${formatDateTime(entry.startedAt)}?`,
    );
    if (!confirmed) return;
    const result = await actionDeleteTimeEntry(entry.id);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Запись не удалена", description: result.error });
      return;
    }
    setEntries((prev) => prev.filter((item) => item.id !== entry.id));
    onIssueChange({ spentDelta: -entry.minutes });
    toast.push({ tone: "success", title: "Запись времени удалена" });
    router.refresh();
  };

  return (
    <section className="rounded-lg border border-border bg-surface p-3" aria-label="Время">
      <header className="mb-2 flex items-center gap-2">
        <h3 className="text-xs font-semibold">Время</h3>
        <SpentEstimate spent={spent} estimate={estimate} className="ml-auto text-xs" />
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <TimerButton
          issueKey={issueKey}
          running={Boolean(timerStartedAt)}
          showLabel
          onChanged={handleTimerChange}
        />
        {timerStartedAt ? (
          <TimerClock
            startedAt={timerStartedAt}
            className="text-sm font-medium text-accent"
          />
        ) : (
          <span className="text-xs text-muted-foreground">Таймер не запущен</span>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          записано {formatMinutes(spent)}
        </span>
      </div>

      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submitEntry();
        }}
      >
        <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
          Дата
          <Input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="h-8 w-[9.5rem]"
            aria-label="Дата записи"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
          Часы
          <Input
            type="number"
            min={0}
            max={24}
            value={hours}
            onChange={(event) => setHours(event.target.value)}
            placeholder="0"
            className="h-8 w-16"
            aria-label="Часы"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
          Мин
          <Input
            type="number"
            min={0}
            max={59}
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
            placeholder="0"
            className="h-8 w-16"
            aria-label="Минуты"
          />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-[11px] text-muted-foreground">
          Заметка
          <Input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Что делали"
            maxLength={500}
            className="h-8"
            aria-label="Комментарий к записи"
          />
        </label>
        <Button type="submit" variant="outline" size="sm" disabled={pending}>
          <Plus size={13} aria-hidden />
          Добавить
        </Button>
      </form>

      {entries.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-0.5 border-t border-border pt-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="group flex items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-surface-2"
            >
              <span className="w-[4.5rem] shrink-0 text-muted-foreground">
                {formatDateTime(entry.startedAt).slice(0, 10)}
              </span>
              {entry.endedAt ? (
                <span className="w-16 shrink-0 font-medium tabular-nums">
                  {formatMinutes(entry.minutes)}
                </span>
              ) : (
                <TimerClock
                  startedAt={entry.startedAt}
                  className="w-16 shrink-0 font-medium text-accent"
                />
              )}
              <span
                className={cn("min-w-0 flex-1 truncate", !entry.note && "text-muted-foreground")}
                title={entry.note ?? ""}
              >
                {entry.note ?? "без комментария"}
              </span>
              <button
                type="button"
                onClick={() => void removeEntry(entry)}
                className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:text-danger focus:opacity-100 group-hover:opacity-100"
                aria-label="Удалить запись времени"
              >
                <Trash2 size={12} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 border-t border-border pt-2 text-xs text-muted-foreground">
          Записей времени пока нет — запустите таймер или добавьте время вручную.
        </p>
      )}
    </section>
  );
}
