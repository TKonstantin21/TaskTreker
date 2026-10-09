"use client";

import * as React from "react";
import { Check, ChevronDown, Plus, X } from "lucide-react";
import {
  ISSUE_STATUSES,
  nextStatuses,
  PRIORITIES,
  PRIORITY_META,
  STATUS_META,
  TYPE_META,
  type IssueStatusCode,
  type IssueTypeCode,
  type PriorityCode,
} from "@/lib/constants";
import { Popover, PopoverContent, PopoverTrigger, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/popover";
import { Badge } from "@/components/ui/primitives";
import { Input } from "@/components/ui/input";
import { cn, todayISODate } from "@/lib/utils";
import type { SprintState } from "@/lib/sprints";
import { actionCreateLabel } from "@/app/actions";
import { useToast } from "@/components/ui/toast";

function TriggerButton({
  children,
  className,
  title,
  disabled,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  disabled?: boolean;
}) {
  return (
    <PopoverTrigger asChild>
      <button
        type="button"
        title={title}
        disabled={disabled}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2 text-sm hover:bg-surface-2",
          className,
        )}
      >
        {children}
        <ChevronDown size={13} className="shrink-0 text-muted-foreground" aria-hidden />
      </button>
    </PopoverTrigger>
  );
}

/**
 * Селектор статуса. Показывает только допустимые переходы (SPEC 5.2),
 * остальные — недоступны, чтобы не давать собрать невалидный workflow.
 */
export function StatusSelect({
  value,
  onChange,
  disabled,
}: {
  value: IssueStatusCode;
  onChange: (status: IssueStatusCode) => void;
  disabled?: boolean;
}) {
  const allowed = React.useMemo(() => new Set(nextStatuses(value)), [value]);

  return (
    <Popover>
      <TriggerButton className="min-w-[130px]" title="Статус задачи">
        <span className={cn("h-2 w-2 rounded-full", STATUS_META[value].dot)} aria-hidden />
        <span className="truncate">{STATUS_META[value].title}</span>
      </TriggerButton>
      <PopoverContent className="min-w-52">
        <MenuLabel>Перевести в</MenuLabel>
        {ISSUE_STATUSES.filter((status) => status !== value).map((status) => {
          const permitted = allowed.has(status);
          return (
            <MenuItem
              key={status}
              disabled={!permitted || disabled}
              title={permitted ? undefined : "Недопустимый переход: из завершённого статуса доступно только переоткрытие"}
              onClick={() => permitted && onChange(status)}
              className={cn(!permitted && "opacity-40")}
            >
              <span className={cn("h-2 w-2 rounded-full", STATUS_META[status].dot)} aria-hidden />
              <span className="flex-1 truncate">{STATUS_META[status].title}</span>
              {permitted ? null : <span className="text-[10px] text-muted-foreground">запрещён</span>}
            </MenuItem>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}

export function PrioritySelect({
  value,
  onChange,
}: {
  value: PriorityCode;
  onChange: (priority: PriorityCode) => void;
}) {
  return (
    <Popover>
      <TriggerButton title="Приоритет">
        <span className={cn("h-2.5 w-1.5 rounded-full", PRIORITY_META[value].bar)} aria-hidden />
        <span className="truncate">{PRIORITY_META[value].title}</span>
      </TriggerButton>
      <PopoverContent className="min-w-44">
        <MenuLabel>Приоритет</MenuLabel>
        {PRIORITIES.map((priority) => (
          <MenuItem key={priority} active={priority === value} onClick={() => onChange(priority)}>
            <span className={cn("h-2.5 w-1.5 rounded-full", PRIORITY_META[priority].bar)} aria-hidden />
            <span className="flex-1">{PRIORITY_META[priority].title}</span>
            {priority === value ? <Check size={13} aria-hidden /> : null}
          </MenuItem>
        ))}
      </PopoverContent>
    </Popover>
  );
}

export function TypeSelect({
  value,
  onChange,
}: {
  value: IssueTypeCode;
  onChange: (type: IssueTypeCode) => void;
}) {
  return (
    <Popover>
      <TriggerButton title="Тип задачи">
        <span className="truncate">{TYPE_META[value].title}</span>
      </TriggerButton>
      <PopoverContent className="min-w-44">
        <MenuLabel>Тип</MenuLabel>
        {(Object.keys(TYPE_META) as IssueTypeCode[]).map((type) => (
          <MenuItem key={type} active={type === value} onClick={() => onChange(type)}>
            <span className={cn("flex-1", TYPE_META[type].accent)}>{TYPE_META[type].title}</span>
            <span className="text-[10px] text-muted-foreground">{type}</span>
          </MenuItem>
        ))}
      </PopoverContent>
    </Popover>
  );
}

/** Выбор даты дедлайна: пресеты + ручной ввод. */
export function DueDateInput({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (date: string | null) => void;
}) {
  const [draft, setDraft] = React.useState(value ? value.slice(0, 10) : "");

  React.useEffect(() => {
    setDraft(value ? value.slice(0, 10) : "");
  }, [value]);

  const presets: { label: string; date: () => string | null }[] = [
    { label: "Сегодня", date: () => todayISODate() },
    {
      label: "Завтра",
      date: () => {
        const d = new Date();
        d.setDate(d.getDate() + 1);
        return d.toISOString().slice(0, 10);
      },
    },
    {
      label: "+7 дней",
      date: () => {
        const d = new Date();
        d.setDate(d.getDate() + 7);
        return d.toISOString().slice(0, 10);
      },
    },
    { label: "Без дедлайна", date: () => null },
  ];

  return (
    <Popover>
      <TriggerButton title="Дедлайн">
        <span className="truncate">{value ? value.slice(0, 10) : "Дедлайн"}</span>
      </TriggerButton>
      <PopoverContent className="min-w-56 space-y-1">
        <MenuLabel>Дедлайн</MenuLabel>
        {presets.map((preset) => (
          <MenuItem key={preset.label} onClick={() => onChange(preset.date())}>
            {preset.label}
          </MenuItem>
        ))}
        <MenuSeparator />
        <div className="px-2 py-1.5">
          <label htmlFor="due-date-input" className="mb-1 block text-[11px] text-muted-foreground">
            Своя дата
          </label>
          <Input
            id="due-date-input"
            type="date"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className="h-8"
          />
          <div className="mt-2 flex gap-1.5">
            <button
              type="button"
              onClick={() => onChange(draft || null)}
              disabled={!draft}
              className="rounded-md bg-accent px-2 py-1 text-xs font-medium text-accent-foreground disabled:opacity-50"
            >
              Применить
            </button>
            {value ? (
              <button
                type="button"
                onClick={() => onChange(null)}
                className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-surface-2"
              >
                Очистить
              </button>
            ) : null}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Оценка в минутах с быстрыми пресетами. */
export function EstimateInput({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (minutes: number | null) => void;
}) {
  const [draft, setDraft] = React.useState(value === null ? "" : String(value));

  React.useEffect(() => {
    setDraft(value === null ? "" : String(value));
  }, [value]);

  const presets = [15, 30, 60, 90, 120, 240];

  return (
    <Popover>
      <TriggerButton title="Оценка в минутах">
        <span className="truncate">{value === null ? "Оценка" : `${value} мин`}</span>
      </TriggerButton>
      <PopoverContent className="min-w-56 space-y-1">
        <MenuLabel>Оценка, мин</MenuLabel>
        <div className="grid grid-cols-3 gap-1 px-1">
          {presets.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => onChange(preset)}
              className={cn(
                "rounded-md border border-border px-2 py-1 text-xs hover:bg-surface-2",
                value === preset && "border-accent text-accent",
              )}
            >
              {preset}
            </button>
          ))}
        </div>
        <MenuSeparator />
        <div className="flex items-center gap-1.5 px-2 py-1.5">
          <Input
            type="number"
            min={0}
            step={5}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Своё значение"
            className="h-8"
            aria-label="Оценка в минутах"
          />
          <button
            type="button"
            onClick={() => {
              const parsed = Number(draft);
              if (Number.isFinite(parsed)) onChange(Math.max(0, Math.floor(parsed / 5) * 5));
            }}
            disabled={draft === ""}
            className="shrink-0 rounded-md bg-accent px-2 py-1 text-xs font-medium text-accent-foreground disabled:opacity-50"
          >
            ОК
          </button>
        </div>
        {value !== null ? (
          <MenuItem onClick={() => onChange(null)}>Без оценки</MenuItem>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

export type PickerLabel = { id: string; name: string; color: string };

/** Мультивыбор меток с созданием новой прямо из списка (SPEC 7.1.6). */
export function LabelPicker({
  labels,
  selected,
  onChange,
}: {
  labels: PickerLabel[];
  selected: PickerLabel[];
  onChange: (labels: PickerLabel[]) => void;
}) {
  const toast = useToast();
  const [query, setQuery] = React.useState("");
  const [pending, setPending] = React.useState(false);

  const selectedIds = new Set(selected.map((label) => label.id));

  const toggle = (label: PickerLabel) => {
    onChange(
      selectedIds.has(label.id)
        ? selected.filter((item) => item.id !== label.id)
        : [...selected, label],
    );
  };

  const create = async () => {
    const name = query.trim();
    if (!name || pending) return;
    setPending(true);
    const result = await actionCreateLabel({ name });
    setPending(false);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Метка не создана", description: result.error });
      return;
    }
    onChange([...selected, { id: result.data.id, name: result.data.name, color: result.data.color }]);
    setQuery("");
    toast.push({ tone: "success", title: `Метка «${result.data.name}» создана` });
  };

  const filtered = labels.filter((label) =>
    label.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const exactExists = labels.some((label) => label.name === query.trim().toLowerCase());

  return (
    <Popover>
      <TriggerButton title="Метки" className="min-w-[120px]">
        {selected.length === 0 ? (
          <span className="text-muted-foreground">Метки</span>
        ) : (
          <span className="truncate">{selected.map((label) => label.name).join(", ")}</span>
        )}
      </TriggerButton>
      <PopoverContent className="w-64">
        {selected.length > 0 ? (
          <div className="mb-1 flex flex-wrap gap-1 px-1 pb-1">
            {selected.map((label) => (
              <button key={label.id} type="button" onClick={() => toggle(label)} title="Убрать метку">
                <Badge color={label.color}>
                  {label.name}
                  <X size={10} aria-hidden />
                </Badge>
              </button>
            ))}
          </div>
        ) : null}

        <div className="px-1 pb-1">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void create();
              }
            }}
            placeholder="Найти или создать метку"
            className="h-8"
            aria-label="Поиск метки"
          />
        </div>

        <div className="scrollbar-slim max-h-56 overflow-y-auto">
          {filtered.length === 0 && !exactExists ? (
            <button
              type="button"
              onClick={create}
              disabled={query.trim().length === 0 || pending}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-surface-2 disabled:opacity-50"
            >
              <Plus size={13} aria-hidden />
              Создать «{query.trim()}»
            </button>
          ) : (
            filtered.map((label) => (
              <MenuItem key={label.id} active={selectedIds.has(label.id)} onClick={() => toggle(label)}>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: label.color }} aria-hidden />
                <span className="flex-1 truncate">{label.name}</span>
                {selectedIds.has(label.id) ? <Check size={13} aria-hidden /> : null}
              </MenuItem>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Названия состояний спринта — нужны и выбору спринта, и массовым операциям. */
export const SPRINT_STATE_TITLES: Record<SprintState, string> = {
  planned: "план",
  active: "идёт",
  closed: "закрыт",
};

/**
 * Выбор спринта задачи (SPEC 7.3.1): «Не в спринте» + спринты проекта с
 * состоянием. Закрытый спринт — read-only, закрытые спринты недоступны как цель.
 */
export function SprintSelect({
  sprints,
  value,
  sprintName,
  disabled,
  onChange,
}: {
  sprints: { id: string; name: string; state: SprintState }[];
  value: string | null;
  sprintName?: string | null;
  /** Задача состоит в закрытом спринте — изменение запрещено. */
  disabled?: boolean;
  onChange: (sprintId: string | null) => void;
}) {
  return (
    <Popover>
      <TriggerButton
        title={disabled ? "Спринт закрыт — переоткройте его, чтобы менять задачу" : "Спринт"}
        disabled={disabled}
        className="min-w-[130px]"
      >
        <span className={cn("truncate", !value && "text-muted-foreground")}>
          {value ? sprintName ?? "Спринт" : "Не в спринте"}
        </span>
      </TriggerButton>
      <PopoverContent className="min-w-56">
        <MenuLabel>Спринт</MenuLabel>
        <MenuItem active={!value} onClick={() => value !== null && onChange(null)}>
          Не в спринте
        </MenuItem>
        <MenuSeparator />
        {sprints.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            Спринтов пока нет — создайте их на доске проекта.
          </p>
        ) : (
          sprints.map((sprint) => (
            <MenuItem
              key={sprint.id}
              active={sprint.id === value}
              disabled={sprint.state === "closed"}
              title={sprint.state === "closed" ? "Спринт закрыт" : undefined}
              onClick={() => sprint.id !== value && onChange(sprint.id)}
            >
              <span className="flex-1 truncate">{sprint.name}</span>
              <span className="text-[10px] text-muted-foreground">
                {SPRINT_STATE_TITLES[sprint.state]}
              </span>
              {sprint.id === value ? <Check size={13} aria-hidden /> : null}
            </MenuItem>
          ))
        )}
      </PopoverContent>
    </Popover>
  );
}