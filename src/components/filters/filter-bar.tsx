"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Filter, X, LayoutGrid, List, Bookmark, BookmarkPlus, Trash2, ArrowUpDown } from "lucide-react";
import {
  ISSUE_STATUSES,
  PRIORITIES,
  PRIORITY_META,
  STATUS_META,
  TYPE_META,
  type IssueStatusCode,
  type IssueTypeCode,
  type PriorityCode,
} from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  EMPTY_FILTERS,
  SORT_OPTIONS,
  countActiveFilters,
  type BoardFilters,
  type SortValue,
} from "@/lib/filter-params";
import { useToast } from "@/components/ui/toast";
import { actionDeleteView, actionSaveView } from "@/app/actions";

export { EMPTY_FILTERS, countActiveFilters, filtersFromParams, filtersToParams, SORT_OPTIONS } from "@/lib/filter-params";
export type { BoardFilters, SortValue } from "@/lib/filter-params";

export type SavedView = { id: string; name: string; filters: string };

/** Панель фильтров, вида и сохранённых представлений (SPEC 7.1.7). */
export function FilterBar({
  filters,
  onChange,
  sort,
  onSortChange,
  view,
  labelOptions,
  savedViews,
  showViewToggle = true,
  boardHref = "",
  listHref = "",
}: {
  filters: BoardFilters;
  onChange: (filters: BoardFilters) => void;
  sort: SortValue;
  onSortChange: (sort: SortValue) => void;
  view: "board" | "list";
  labelOptions: { id: string; name: string; color: string }[];
  savedViews: SavedView[];
  showViewToggle?: boolean;
  boardHref?: string;
  listHref?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [searchDraft, setSearchDraft] = React.useState(filters.search);
  const [viewName, setViewName] = React.useState("");

  // Актуальные фильтры и колбэк храним в ref, чтобы debounce зависел только от ввода.
  const latest = React.useRef({ filters, onChange });
  React.useEffect(() => {
    latest.current = { filters, onChange };
  });

  React.useEffect(() => {
    setSearchDraft(filters.search);
  }, [filters.search]);

  // Поиск с задержкой, чтобы не перезапрашивать данные на каждый символ.
  React.useEffect(() => {
    const timer = setTimeout(() => {
      const current = latest.current;
      if (searchDraft !== current.filters.search) {
        current.onChange({ ...current.filters, search: searchDraft });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [searchDraft]);

  const active = countActiveFilters(filters);
  const patch = (partial: Partial<BoardFilters>) => onChange({ ...filters, ...partial });

  const toggleIn = <T extends string>(list: T[], value: T): T[] =>
    list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

  const saveView = async () => {
    const name = viewName.trim();
    if (!name) return;
    const result = await actionSaveView(name, filters);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Представление не сохранено", description: result.error });
      return;
    }
    setViewName("");
    toast.push({ tone: "success", title: `Представление «${name}» сохранено` });
    router.refresh();
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2">
      <MultiSelect
        label="Статус"
        count={filters.statuses.length}
        title="Фильтр по статусу"
        options={ISSUE_STATUSES.map((status) => ({
          value: status,
          label: STATUS_META[status].title,
          swatch: <span className={cn("h-2 w-2 rounded-full", STATUS_META[status].dot)} aria-hidden />,
        }))}
        selected={filters.statuses}
        onToggle={(value) => patch({ statuses: toggleIn(filters.statuses, value) as IssueStatusCode[] })}
        onClear={() => patch({ statuses: [] })}
      />

      <MultiSelect
        label="Приоритет"
        count={filters.priorities.length}
        title="Фильтр по приоритету"
        options={PRIORITIES.map((priority) => ({
          value: priority,
          label: PRIORITY_META[priority].title,
          swatch: <span className={cn("h-2.5 w-1.5 rounded-full", PRIORITY_META[priority].bar)} aria-hidden />,
        }))}
        selected={filters.priorities}
        onToggle={(value) => patch({ priorities: toggleIn(filters.priorities, value) as PriorityCode[] })}
        onClear={() => patch({ priorities: [] })}
      />

      <MultiSelect
        label="Тип"
        count={filters.types.length}
        title="Фильтр по типу"
        options={(Object.keys(TYPE_META) as IssueTypeCode[]).map((type) => ({
          value: type,
          label: TYPE_META[type].title,
        }))}
        selected={filters.types}
        onToggle={(value) => patch({ types: toggleIn(filters.types, value) as IssueTypeCode[] })}
        onClear={() => patch({ types: [] })}
      />

      <MultiSelect
        label="Метки"
        count={filters.labels.length}
        title="Фильтр по меткам"
        options={labelOptions.map((label) => ({
          value: label.name,
          label: label.name,
          swatch: <span className="h-2 w-2 rounded-full" style={{ backgroundColor: label.color }} aria-hidden />,
        }))}
        selected={filters.labels}
        onToggle={(value) => patch({ labels: toggleIn(filters.labels, value) })}
        onClear={() => patch({ labels: [] })}
        footer={
          filters.labels.length > 1 ? (
            <button
              type="button"
              onClick={() => patch({ labelMode: filters.labelMode === "all" ? "any" : "all" })}
              className="mt-1 w-full rounded-md px-2 py-1 text-left text-xs text-accent hover:bg-surface-2"
            >
              Режим: {filters.labelMode === "all" ? "все метки" : "любая из меток"}
            </button>
          ) : null
        }
      />

      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            title="Фильтр по спринту (SPEC 7.3.1)"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2 text-sm hover:bg-surface-2"
          >
            <Filter size={13} className="text-muted-foreground" aria-hidden />
            Спринт
            {filters.sprint ? <span className="text-accent">•</span> : null}
          </button>
        </PopoverTrigger>
        <PopoverContent className="min-w-56">
          <MenuLabel>Спринт</MenuLabel>
          <MenuItem active={!filters.sprint} onClick={() => patch({ sprint: "" })}>
            Любой
          </MenuItem>
          <MenuItem active={filters.sprint === "empty"} onClick={() => patch({ sprint: "empty" })}>
            Спринт: пустые
          </MenuItem>
        </PopoverContent>
      </Popover>

      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            title="Фильтр по дедлайну"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2 text-sm hover:bg-surface-2"
          >
            <Filter size={13} className="text-muted-foreground" aria-hidden />
            Дедлайн
            {filters.due ? <span className="text-accent">•</span> : null}
          </button>
        </PopoverTrigger>
        <PopoverContent className="min-w-48">
          <MenuLabel>Дедлайн</MenuLabel>
          {[
            { value: "", label: "Любой" },
            { value: "overdue", label: "Просроченные" },
            { value: "today", label: "Сегодня" },
            { value: "week", label: "Ближайшие 7 дней" },
            { value: "none", label: "Без дедлайна" },
          ].map((option) => (
            <MenuItem
              key={option.value || "any"}
              active={filters.due === option.value}
              onClick={() => patch({ due: option.value as BoardFilters["due"] })}
            >
              {option.label}
            </MenuItem>
          ))}
        </PopoverContent>
      </Popover>

      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            title="Сортировка"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2 text-sm hover:bg-surface-2"
          >
            <ArrowUpDown size={13} className="text-muted-foreground" aria-hidden />
            {SORT_OPTIONS.find((option) => option.value === sort)?.label ?? "Сортировка"}
          </button>
        </PopoverTrigger>
        <PopoverContent className="min-w-56">
          <MenuLabel>Сортировка</MenuLabel>
          {SORT_OPTIONS.map((option) => (
            <MenuItem
              key={option.value}
              active={option.value === sort}
              onClick={() => onSortChange(option.value)}
            >
              {option.label}
            </MenuItem>
          ))}
        </PopoverContent>
      </Popover>

      {active > 0 ? (
        <Button variant="ghost" size="sm" onClick={() => onChange(EMPTY_FILTERS)}>
          <X size={13} />
          Сбросить ({active})
        </Button>
      ) : null}

      <div className="ml-auto flex items-center gap-1.5">
        {savedViews.length > 0 ? (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                title="Сохранённые представления"
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2 text-sm hover:bg-surface-2"
              >
                <Bookmark size={13} className="text-muted-foreground" aria-hidden />
                Представления
              </button>
            </PopoverTrigger>
            <PopoverContent className="min-w-56">
              <MenuLabel>Мои представления</MenuLabel>
              {savedViews.map((savedView) => (
                <div key={savedView.id} className="flex items-center gap-1">
                  <MenuItem
                    className="flex-1"
                    onClick={() => {
                      try {
                        onChange({ ...EMPTY_FILTERS, ...(JSON.parse(savedView.filters) as BoardFilters) });
                      } catch {
                        toast.push({ tone: "error", title: "Представление повреждено" });
                      }
                    }}
                  >
                    {savedView.name}
                  </MenuItem>
                  <button
                    type="button"
                    aria-label={`Удалить представление ${savedView.name}`}
                    onClick={async () => {
                      const result = await actionDeleteView(savedView.id);
                      if (!result.ok) {
                        toast.push({ tone: "error", title: "Не удалось удалить", description: result.error });
                        return;
                      }
                      toast.push({ tone: "success", title: `Представление «${result.data.name}» удалено` });
                      router.refresh();
                    }}
                    className="rounded p-1.5 text-muted-foreground hover:bg-surface-2 hover:text-danger"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </PopoverContent>
          </Popover>
        ) : null}

        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              title="Сохранить текущие фильтры как представление"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2 text-sm hover:bg-surface-2"
            >
              <BookmarkPlus size={13} className="text-muted-foreground" aria-hidden />
              Сохранить
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-64 space-y-2">
            <MenuLabel>Сохранить представление</MenuLabel>
            <Input
              value={viewName}
              onChange={(event) => setViewName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void saveView();
                }
              }}
              placeholder="Мои горящие задачи"
              className="h-8"
              aria-label="Название представления"
            />
            <Button variant="primary" size="sm" className="w-full" onClick={saveView} disabled={!viewName.trim()}>
              Сохранить
            </Button>
          </PopoverContent>
        </Popover>

        {showViewToggle ? (
          <div className="flex overflow-hidden rounded-md border border-border">
            <ViewLink
              href={boardHref}
              active={view === "board"}
              title="Доска"
              icon={<LayoutGrid size={13} />}
            />
            <ViewLink
              href={listHref}
              active={view === "list"}
              title="Список"
              icon={<List size={13} />}
              className="border-l border-border"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ViewLink({
  href,
  active,
  title,
  icon,
  className,
}: {
  href: string;
  active: boolean;
  title: string;
  icon: React.ReactNode;
  className?: string;
}) {
  return (
    <a
      href={href}
      title={title}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 px-2.5 text-sm transition-colors",
        active ? "bg-surface-2 font-medium" : "text-muted-foreground hover:bg-surface-2",
        className,
      )}
    >
      {icon}
    </a>
  );
}

type Option = { value: string; label: string; swatch?: React.ReactNode };

function MultiSelect({
  label,
  count,
  title,
  options,
  selected,
  onToggle,
  onClear,
  footer,
}: {
  label: string;
  count: number;
  title: string;
  options: Option[];
  selected: string[];
  onToggle: (value: string) => void;
  onClear: () => void;
  footer?: React.ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={title}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2 text-sm hover:bg-surface-2",
            count > 0 && "border-accent/50 text-accent",
          )}
        >
          {label}
          {count > 0 ? <span className="text-[11px] font-medium">{count}</span> : null}
        </button>
      </PopoverTrigger>
      <PopoverContent className="min-w-52">
        <div className="flex items-center justify-between px-2 py-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {label}
          </span>
          {count > 0 ? (
            <button
              type="button"
              onClick={onClear}
              className="text-[11px] text-accent hover:underline"
            >
              Сбросить
            </button>
          ) : null}
        </div>
        <div className="scrollbar-slim max-h-60 overflow-y-auto">
          {options.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">Нет вариантов</p>
          ) : (
            options.map((option) => (
              <MenuItem
                key={option.value}
                active={selected.includes(option.value)}
                onClick={() => onToggle(option.value)}
              >
                {option.swatch}
                <span className="flex-1 truncate">{option.label}</span>
                {selected.includes(option.value) ? <span className="text-accent">✓</span> : null}
              </MenuItem>
            ))
          )}
        </div>
        {footer ? <MenuSeparator /> : null}
        {footer}
      </PopoverContent>
    </Popover>
  );
}