"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { ISSUE_TYPES, TYPE_META, type IssueTypeCode } from "@/lib/constants";
import { FREQUENCIES, FREQUENCY_TITLES, type Frequency } from "@/lib/recurring";
import { cn } from "@/lib/utils";
import type { RecurringRuleInput } from "@/lib/validation";
import {
  actionCreateRecurringRule,
  actionDeleteRecurringRule,
  actionUpdateRecurringRule,
} from "@/app/actions/stage3";
import type { RecurringRuleDto } from "@/server/services/recurring";

/** Повторяющиеся задачи (SPEC 7.3.5): список правил, создание, вкл/выкл, удаление. */

type ProjectOption = { id: string; key: string; name: string; archived: boolean };

/** Дни недели 0..6 (0 = воскресенье), в порядке понедельник → воскресенье. */
const WEEKDAYS: { value: number; short: string; title: string }[] = [
  { value: 1, short: "Пн", title: "понедельник" },
  { value: 2, short: "Вт", title: "вторник" },
  { value: 3, short: "Ср", title: "среда" },
  { value: 4, short: "Чт", title: "четверг" },
  { value: 5, short: "Пт", title: "пятница" },
  { value: 6, short: "Сб", title: "суббота" },
  { value: 0, short: "Вс", title: "воскресенье" },
];

const UNIT_TITLES: Record<string, [string, string, string]> = {
  DAILY: ["день", "дня", "дней"],
  WEEKLY: ["неделя", "недели", "недель"],
  MONTHLY: ["месяц", "месяца", "месяцев"],
};

function pluralRu(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** «Каждый день» / «Каждые 2 недели» — подпись частоты для списка. */
export function formatFrequency(frequency: string, interval: number): string {
  if (interval === 1) {
    if (frequency === "DAILY") return "Каждый день";
    if (frequency === "WEEKLY") return "Каждую неделю";
    if (frequency === "MONTHLY") return "Каждый месяц";
  }
  const unit = UNIT_TITLES[frequency] ?? ["день", "дня", "дней"];
  return `Каждые ${interval} ${pluralRu(interval, unit[0], unit[1], unit[2])}`;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("ru-RU");
}

function todayISO(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function RecurringSection({
  rules,
  projects,
}: {
  rules: RecurringRuleDto[];
  projects: ProjectOption[];
}) {
  const router = useRouter();
  const toast = useToast();

  const [open, setOpen] = React.useState(false);
  const [projectId, setProjectId] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [type, setType] = React.useState<IssueTypeCode>("TASK");
  const [frequency, setFrequency] = React.useState<Frequency>("DAILY");
  const [interval, setInterval] = React.useState("1");
  const [weekdays, setWeekdays] = React.useState<number[]>([1]);
  const [nextAt, setNextAt] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const resetForm = () => {
    setProjectId(projects.find((project) => !project.archived)?.id ?? "");
    setTitle("");
    setType("TASK");
    setFrequency("DAILY");
    setInterval("1");
    setWeekdays([1]);
    setNextAt(todayISO());
    setDescription("");
    setErrors({});
  };

  const toggleForm = () => {
    const next = !open;
    setOpen(next);
    if (next) resetForm();
  };

  const toggleWeekday = (value: number) => {
    setWeekdays((prev) =>
      prev.includes(value)
        ? prev.filter((day) => day !== value)
        : [...prev, value].sort((a, b) => a - b),
    );
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;

    const trimmed = title.trim();
    const intervalValue = Number(interval);
    const nextErrors: Record<string, string> = {};
    if (projectId.length === 0) nextErrors.projectId = "Укажите проект";
    if (trimmed.length === 0) nextErrors.title = "Укажите заголовок";
    if (!Number.isInteger(intervalValue) || intervalValue < 1 || intervalValue > 365) {
      nextErrors.interval = "Интервал: целое число от 1 до 365";
    }
    if (nextAt.length === 0) nextErrors.nextAt = "Укажите дату следующего создания";
    if (frequency === "WEEKLY" && weekdays.length === 0) {
      nextErrors.weekdays = "Выберите хотя бы один день недели";
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      toast.push({ tone: "error", title: "Проверьте форму", description: Object.values(nextErrors)[0] });
      return;
    }

    setPending(true);
    setErrors({});
    // Явные значения: interval — число, nextAt — строка YYYY-MM-DD,
    // weekdays отправляем только для WEEKLY (иначе omit).
    const payload: RecurringRuleInput = {
      projectId,
      title: trimmed,
      description: description.trim() || null,
      type,
      frequency,
      interval: intervalValue,
      nextAt,
      ...(frequency === "WEEKLY" ? { weekdays } : {}),
    };
    const result = await actionCreateRecurringRule(payload);
    setPending(false);

    if (!result.ok) {
      setErrors(result.fields ?? {});
      toast.push({ tone: "error", title: "Правило не создано", description: result.error });
      return;
    }

    setOpen(false);
    resetForm();
    toast.push({ tone: "success", title: `Правило «${result.data.title}» создано` });
    router.refresh();
  };

  const toggleActive = async (rule: RecurringRuleDto) => {
    if (busyId) return;
    setBusyId(rule.id);
    const result = await actionUpdateRecurringRule(rule.id, { active: !rule.active });
    setBusyId(null);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Правило не обновлено", description: result.error });
      return;
    }
    toast.push({
      tone: "success",
      title: result.data.active ? "Правило включено" : "Правило выключено",
    });
    router.refresh();
  };

  const remove = async (rule: RecurringRuleDto) => {
    const confirmed = window.confirm(
      `Удалить правило «${rule.title}»? Повторяющиеся задачи создаваться не будут.`,
    );
    if (!confirmed) return;

    if (busyId) return;
    setBusyId(rule.id);
    const result = await actionDeleteRecurringRule(rule.id);
    setBusyId(null);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Не удалось удалить", description: result.error });
      return;
    }
    toast.push({ tone: "success", title: "Правило удалено" });
    router.refresh();
  };

  return (
    <section className="rounded-lg border border-border bg-surface">
      <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Повторяющиеся задачи</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Правило создаёт новую задачу по расписанию; прошлый экземпляр закрывается автоматически.
          </p>
        </div>
        <Button variant={open ? "secondary" : "outline"} size="sm" onClick={toggleForm}>
          {open ? <X size={14} aria-hidden /> : <Plus size={14} aria-hidden />}
          {open ? "Закрыть" : "Новое правило"}
        </Button>
      </header>

      {open ? (
        <form
          className="flex flex-col gap-4 border-b border-border bg-surface-2/50 p-4"
          onSubmit={(event) => void submit(event)}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Проект" required error={errors.projectId} htmlFor="recurring-project">
              <select
                id="recurring-project"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm"
              >
                <option value="">Выберите проект</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id} disabled={project.archived}>
                    {project.key} · {project.name}
                    {project.archived ? " (в архиве)" : ""}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Заголовок" required error={errors.title} htmlFor="recurring-title">
              <Input
                id="recurring-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Еженедельный отчёт по проекту"
                maxLength={200}
                autoFocus
              />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Тип" htmlFor="recurring-type">
              <select
                id="recurring-type"
                value={type}
                onChange={(event) => setType(event.target.value as IssueTypeCode)}
                className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm"
              >
                {ISSUE_TYPES.map((code) => (
                  <option key={code} value={code}>
                    {TYPE_META[code].title}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Частота" htmlFor="recurring-frequency">
              <select
                id="recurring-frequency"
                value={frequency}
                onChange={(event) => setFrequency(event.target.value as Frequency)}
                className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm"
              >
                {FREQUENCIES.map((code) => (
                  <option key={code} value={code}>
                    {FREQUENCY_TITLES[code]}
                  </option>
                ))}
              </select>
            </Field>

            <Field
              label="Интервал"
              hint="Периодов между созданиями, от 1 до 365"
              error={errors.interval}
              htmlFor="recurring-interval"
            >
              <Input
                id="recurring-interval"
                type="number"
                min={1}
                max={365}
                step={1}
                value={interval}
                onChange={(event) => setInterval(event.target.value)}
                className="w-28"
              />
            </Field>
          </div>

          {frequency === "WEEKLY" ? (
            <Field
              label="Дни недели"
              required
              hint="Дни, в которые создаётся задача"
              error={errors.weekdays}
            >
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((day) => {
                  const checked = weekdays.includes(day.value);
                  return (
                    <label
                      key={day.value}
                      title={day.title}
                      className={cn(
                        "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border px-2 text-sm",
                        checked ? "bg-surface-2 font-medium" : "bg-surface text-muted-foreground hover:bg-surface-2",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleWeekday(day.value)}
                        aria-label={day.title}
                      />
                      {day.short}
                    </label>
                  );
                })}
              </div>
            </Field>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Дата следующего создания"
              required
              error={errors.nextAt}
              htmlFor="recurring-next-at"
            >
              <Input
                id="recurring-next-at"
                type="date"
                value={nextAt}
                onChange={(event) => setNextAt(event.target.value)}
                className="w-44"
              />
            </Field>
          </div>

          <Field label="Описание" hint="Необязательно — текст создаваемой задачи" htmlFor="recurring-description">
            <Textarea
              id="recurring-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              maxLength={5000}
              placeholder="Что нужно сделать и по каким критериям"
            />
          </Field>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={toggleForm}>
              Отмена
            </Button>
            <Button variant="primary" type="submit" disabled={pending}>
              {pending ? "Сохранение…" : "Создать"}
            </Button>
          </div>
        </form>
      ) : null}

      {rules.length === 0 ? (
        <EmptyState
          className="m-4"
          title="Правил пока нет"
          description="Создайте правило — и задачи будут появляться на доске по расписанию."
        />
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {rules.map((rule) => (
            <li key={rule.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5">
              <Badge>{rule.projectKey}</Badge>
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="truncate text-sm font-medium">{rule.title}</span>
                <Badge>{TYPE_META[rule.type].title}</Badge>
              </div>
              <span className="w-32 shrink-0 text-xs text-muted-foreground">
                {formatFrequency(rule.frequency, rule.interval)}
              </span>
              <span className="w-28 shrink-0 text-xs text-muted-foreground" title="Следующий запуск">
                {formatDate(rule.nextAt)}
              </span>
              <Badge color={rule.active ? "#10b981" : undefined}>
                {rule.active ? "Активно" : "Выключено"}
              </Badge>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busyId === rule.id}
                  onClick={() => void toggleActive(rule)}
                >
                  {rule.active ? "Выключить" : "Включить"}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={busyId === rule.id}
                  onClick={() => void remove(rule)}
                  title={`Удалить правило ${rule.title}`}
                  aria-label={`Удалить правило ${rule.title}`}
                >
                  <Trash2 size={14} />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
