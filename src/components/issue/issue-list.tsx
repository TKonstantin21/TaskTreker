"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarDays,
  Clock3,
  GripVertical,
  Square,
  SquareCheck,
} from "lucide-react";
import {
  PRIORITY_META,
  STATUS_META,
  TYPE_META,
  type IssueStatusCode,
} from "@/lib/constants";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import {
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { StatusSelect, SPRINT_STATE_TITLES } from "@/components/issue/property-selects";
import { useToast } from "@/components/ui/toast";
import { useHotkeys } from "@/lib/keyboard";
import { actionBulkUpdateIssues, actionMoveIssue } from "@/app/actions";
import { actionAddIssuesToSprint } from "@/app/actions/stage3";
import { formatDate, formatMinutes, isOverdue, plural } from "@/lib/utils";
import type { IssueDto } from "@/server/services/issues";
import type { SprintDto } from "@/server/services/sprints";

const ROW_HEIGHT = 40;
const OVERSCAN = 8;

/**
 * Таблица задач с виртуализацией: рендерим только видимые строки, поэтому
 * проект на тысячи задач не превращается в лаг (SPEC 7.1.8).
 */
export function IssueList({
  initialIssues,
  sprints = [],
}: {
  initialIssues: IssueDto[];
  /** Спринты проекта — цель массового добавления (SPEC 7.3.1). */
  sprints?: SprintDto[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [issues, setIssues] = React.useState(initialIssues);
  const [selected, setSelected] = React.useState<Set<string>>(() => new Set());
  const [focusIndex, setFocusIndex] = React.useState<number | null>(null);
  const [sprintMenuOpen, setSprintMenuOpen] = React.useState(false);
  const [scrollTop, setScrollTop] = React.useState(0);
  const [viewportHeight, setViewportHeight] = React.useState(600);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => setIssues(initialIssues), [initialIssues]);

  React.useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewportHeight(element.clientHeight));
    observer.observe(element);
    setViewportHeight(element.clientHeight);
    return () => observer.disconnect();
  }, []);

  const total = issues.length;
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const end = Math.min(total, Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN);
  const visible = issues.slice(start, end);

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected((prev) => (prev.size === total ? new Set() : new Set(issues.map((issue) => issue.key))));
  };

  // Фокус клавиатурой (SPEC, этап 4): j/k — по строкам, x — отметить строку.
  const activeIndex =
    focusIndex === null ? null : Math.max(0, Math.min(focusIndex, total - 1));

  useHotkeys({
    j: () => setFocusIndex((prev) => Math.min((prev ?? -1) + 1, total - 1)),
    k: () => setFocusIndex((prev) => Math.max((prev ?? total) - 1, 0)),
    x: () => {
      if (activeIndex === null) return;
      const issue = issues[activeIndex];
      if (issue) toggle(issue.key);
    },
  });

  const applyPatch = async (keys: string[], patch: Parameters<typeof actionBulkUpdateIssues>[1], label: string) => {
    const result = await actionBulkUpdateIssues(keys, patch);
    if (!result.ok) {
      toast.push({ tone: "error", title: label + " не удалось", description: result.error });
      return;
    }
    setIssues((prev) =>
      prev.map((item) =>
        keys.includes(item.key)
          ? ({ ...item, ...(patch as unknown as Partial<IssueDto>) } as IssueDto)
          : item,
      ),
    );
    setSelected(new Set());
    toast.push({ tone: "success", title: `${label}: ${result.data.updated}` });
    router.refresh();
  };

  /** Массовое добавление выделенных задач в спринт (SPEC 7.3.1, способ №4). */
  const addToSprint = async (sprintId: string | null, title: string) => {
    const result = await actionAddIssuesToSprint([...selected], sprintId);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Не удалось изменить спринт", description: result.error });
      return;
    }
    setSelected(new Set());
    setSprintMenuOpen(false);
    toast.push({ tone: "success", title, description: `Обновлено задач: ${result.data.updated}` });
    router.refresh();
  };

  const statusChange = async (issue: IssueDto, status: IssueStatusCode) => {
    const result = await actionMoveIssue(issue.key, status, (issue.position ?? 1000) / 2 + 1);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Не удалось перевести", description: result.error });
      return;
    }
    setIssues((prev) => prev.map((item) => (item.key === issue.key ? result.data : item)));
    toast.push({ tone: "success", title: `${issue.key} → ${STATUS_META[status].title}` });
    router.refresh();
  };

  if (total === 0) {
    return (
      <EmptyState
        icon={SquareCheck}
        title="Ничего не найдено"
        description="Под текущие фильтры не подошла ни одна задача. Попробуйте сбросить фильтры или изменить запрос."
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {selected.size > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-accent/40 bg-accent/10 px-4 py-2 text-sm">
          <span className="font-medium">
            Выбрано {selected.size} из {total}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void applyPatch([...selected], { status: "IN_PROGRESS" }, "Перевод в работу")}
          >
            В работу
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void applyPatch([...selected], { status: "DONE" }, "Завершение")}
          >
            Завершить
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void applyPatch([...selected], { priority: "URGENT" }, "Повышение приоритета")}
          >
            Сделать срочными
          </Button>
          {sprints.length > 0 ? (
            <Popover open={sprintMenuOpen} onOpenChange={setSprintMenuOpen}>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="sm">
                  В спринт
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="max-h-72 w-64 overflow-y-auto scrollbar-slim">
                <MenuLabel>Добавить выбранные в спринт</MenuLabel>
                {sprints.map((sprint) => (
                  <MenuItem
                    key={sprint.id}
                    disabled={sprint.state === "closed"}
                    title={sprint.state === "closed" ? "Спринт закрыт" : undefined}
                    className="disabled:text-muted-foreground disabled:opacity-60"
                    onClick={() => void addToSprint(sprint.id, `В спринт «${sprint.name}»`)}
                  >
                    <span className="flex-1 truncate">{sprint.name}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {SPRINT_STATE_TITLES[sprint.state]}
                    </span>
                  </MenuItem>
                ))}
                <MenuSeparator />
                <MenuItem onClick={() => void addToSprint(null, "Убрано из спринта")}>
                  Убрать из спринта
                </MenuItem>
              </PopoverContent>
            </Popover>
          ) : null}
          <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
            Снять выделение
          </Button>
        </div>
      ) : null}

      <div className="flex items-center gap-3 border-b border-border bg-surface px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <input
          type="checkbox"
          checked={selected.size === total}
          onChange={toggleAll}
          aria-label="Выделить все задачи"
          className="h-3.5 w-3.5 accent-[var(--accent)]"
        />
        <span className="w-16 shrink-0">Ключ</span>
        <span className="min-w-0 flex-1">Название</span>
        <span className="hidden w-28 shrink-0 md:block">Статус</span>
        <span className="hidden w-24 shrink-0 sm:block">Тип</span>
        <span className="hidden w-20 shrink-0 sm:block">Приоритет</span>
        <span className="hidden w-32 shrink-0 lg:block">Дедлайн</span>
        <span className="hidden w-24 shrink-0 lg:block">Оценка</span>
        <span className="w-8 shrink-0" />
      </div>

      <div
        ref={scrollRef}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        className="scrollbar-slim min-h-0 flex-1 overflow-auto"
      >
        <div style={{ height: total * ROW_HEIGHT, position: "relative" }}>
          <div style={{ transform: `translateY(${start * ROW_HEIGHT}px)` }}>
            {visible.map((issue, offset) => (
              <ListRow
                key={issue.id}
                issue={issue}
                index={start + offset}
                focused={activeIndex === start + offset}
                selected={selected.has(issue.key)}
                onToggle={() => toggle(issue.key)}
                onStatusChange={(status) => void statusChange(issue, status)}
              />
            ))}
          </div>
        </div>
      </div>

      <footer className="flex items-center gap-3 border-t border-border bg-surface px-4 py-1.5 text-xs text-muted-foreground">
        <span>
          {plural(total, "задача", "задачи", "задач")} · {plural(visible.length, "строка", "строки", "строк")} в DOM
        </span>
        <span className="ml-auto hidden sm:inline">
          J/K — по строкам, X — отметить, Shift+? — все клавиши
        </span>
      </footer>
    </div>
  );
}

function ListRow({
  issue,
  index,
  focused,
  selected,
  onToggle,
  onStatusChange,
}: {
  issue: IssueDto;
  index: number;
  focused: boolean;
  selected: boolean;
  onToggle: () => void;
  onStatusChange: (status: IssueStatusCode) => void;
}) {
  const terminal = issue.status === "DONE" || issue.status === "CANCELED";
  const overdue = !terminal && isOverdue(issue.dueDate);
  const rowRef = React.useRef<HTMLDivElement>(null);

  // Строка под клавиатурным фокусом: держим фокус и подматываем в видимую
  // область виртуализированного списка.
  React.useEffect(() => {
    if (!focused) return;
    const node = rowRef.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "nearest" });
  }, [focused]);

  return (
    <div
      ref={rowRef}
      data-row-index={index}
      tabIndex={-1}
      className={[
        "flex items-center gap-3 border-b border-border/60 px-4 text-sm focus:outline-none",
        selected ? "bg-accent/10" : "bg-surface hover:bg-surface-2",
        focused ? "ring-1 ring-inset ring-accent" : "",
      ].join(" ")}
      style={{ height: ROW_HEIGHT }}
    >
      <input
        type="checkbox"
        checked={selected}
        onChange={onToggle}
        aria-label={`Выделить ${issue.key}`}
        className="h-3.5 w-3.5 shrink-0 accent-[var(--accent)]"
      />
      <span className="flex w-16 shrink-0 items-center gap-1 font-mono text-xs text-muted-foreground">
        <GripVertical size={12} className="opacity-30" aria-hidden />
        {issue.key}
      </span>

      <Link
        href={`/tasks/${issue.key}`}
        prefetch={false}
        className="flex min-w-0 flex-1 items-center gap-2"
        title={issue.description ?? issue.title}
      >
        {terminal ? (
          <SquareCheck size={14} className="shrink-0 text-muted-foreground" aria-hidden />
        ) : (
          <Square size={14} className="shrink-0 text-muted-foreground" aria-hidden />
        )}
        <span className={terminal ? "truncate text-muted-foreground line-through" : "truncate"}>
          {issue.title}
        </span>
        {issue.labels.map((label) => (
          <Badge key={label.id ?? label.name} color={label.color} className="ml-1 shrink-0">
            {label.name}
          </Badge>
        ))}
      </Link>

      <div className="hidden w-28 shrink-0 md:block">
        <StatusSelect value={issue.status} onChange={onStatusChange} />
      </div>

      <span
        className={`hidden w-24 shrink-0 text-xs sm:block ${TYPE_META[issue.type].accent}`}
      >
        {TYPE_META[issue.type].title}
      </span>

      <span className="hidden w-20 shrink-0 items-center gap-1 text-xs sm:flex">
        <span className={`h-2.5 w-1.5 rounded-full ${PRIORITY_META[issue.priority].bar}`} aria-hidden />
        <span className="truncate">{PRIORITY_META[issue.priority].title}</span>
      </span>

      <span
        className={`hidden w-32 shrink-0 items-center gap-1 text-xs lg:flex ${
          overdue ? "font-medium text-danger" : "text-muted-foreground"
        }`}
      >
        {overdue ? <AlertTriangle size={12} aria-hidden /> : <CalendarDays size={12} aria-hidden />}
        {issue.dueDate ? formatDate(issue.dueDate) : "—"}
      </span>

      <span className="hidden w-24 shrink-0 items-center gap-1 text-xs text-muted-foreground lg:flex">
        <Clock3 size={12} aria-hidden />
        {formatMinutes(issue.estimateMin)}
      </span>

      <span className="w-8 shrink-0" />
    </div>
  );
}