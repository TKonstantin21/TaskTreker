"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  CornerDownLeft,
  FolderKanban,
  Keyboard,
  ListChecks,
  Loader2,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
} from "lucide-react";
import { STATUS_META, TYPE_META } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Kbd } from "@/components/search/search-dialog";
import { searchIssues } from "@/app/actions/search";
import type { SearchHit } from "@/app/actions/search";

export type PaletteProject = { key: string; name: string; color: string; archived: boolean };

type PaletteItem = {
  id: string;
  section: string;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  run: () => void;
};

/**
 * Палитра команд Ctrl+K (SPEC, этап 4): навигация, действия, проекты и
 * поиск по задачам в одном окне с клавиатурной навигацией.
 */
export function CommandPalette({
  open,
  onOpenChange,
  projects,
  activeProjectKey,
  theme,
  onQuickAdd,
  onToggleTheme,
  onShortcuts,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: PaletteProject[];
  /** Ключ проекта, чья доска/список сейчас открыты (для переходов g b / g l). */
  activeProjectKey: string | null;
  theme: "light" | "dark";
  onQuickAdd: () => void;
  onToggleTheme: () => void;
  onShortcuts: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(0);
  const [hits, setHits] = React.useState<SearchHit[]>([]);
  const [loading, setLoading] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open) return;
    setQuery("");
    setActive(0);
    setHits([]);
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(timer);
  }, [open]);

  const go = React.useCallback(
    (href: string) => {
      onOpenChange(false);
      router.push(href);
    },
    [onOpenChange, router],
  );

  const staticItems = React.useMemo<PaletteItem[]>(() => {
    const nav: PaletteItem[] = [
      {
        id: "nav-dashboard",
        section: "Навигация",
        title: "Проекты (дашборд)",
        subtitle: "g d",
        icon: <FolderKanban size={15} aria-hidden />,
        run: () => go("/dashboard"),
      },
      {
        id: "nav-reports",
        section: "Навигация",
        title: "Отчёты",
        subtitle: "g r",
        icon: <BarChart3 size={15} aria-hidden />,
        run: () => go("/reports"),
      },
      {
        id: "nav-settings",
        section: "Навигация",
        title: "Настройки",
        subtitle: "g s",
        icon: <Settings size={15} aria-hidden />,
        run: () => go("/settings"),
      },
    ];

    if (activeProjectKey) {
      nav.unshift(
        {
          id: "nav-board",
          section: "Навигация",
          title: `Доска ${activeProjectKey}`,
          subtitle: "g b",
          icon: <ListChecks size={15} aria-hidden />,
          run: () => go(`/projects/${activeProjectKey}`),
        },
        {
          id: "nav-list",
          section: "Навигация",
          title: `Список задач ${activeProjectKey}`,
          subtitle: "g l",
          icon: <ListChecks size={15} aria-hidden />,
          run: () => go(`/projects/${activeProjectKey}/list`),
        },
      );
    }

    const actions: PaletteItem[] = [
      {
        id: "act-new",
        section: "Действия",
        title: "Новая задача",
        subtitle: "n",
        icon: <Plus size={15} aria-hidden />,
        run: onQuickAdd,
      },
      {
        id: "act-theme",
        section: "Действия",
        title: theme === "dark" ? "Светлая тема" : "Тёмная тема",
        subtitle: "t",
        icon: theme === "dark" ? <Sun size={15} aria-hidden /> : <Moon size={15} aria-hidden />,
        run: onToggleTheme,
      },
      {
        id: "act-shortcuts",
        section: "Действия",
        title: "Справка по горячим клавишам",
        subtitle: "shift+?",
        icon: <Keyboard size={15} aria-hidden />,
        run: onShortcuts,
      },
    ];

    const projectItems: PaletteItem[] = projects.map((project) => ({
      id: `project-${project.key}`,
      section: "Проекты",
      title: project.name,
      subtitle: project.archived ? `${project.key} · в архиве` : project.key,
      icon: (
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-sm"
          style={{ backgroundColor: project.color }}
          aria-hidden
        />
      ),
      run: () => go(`/projects/${project.key}`),
    }));

    return [...nav, ...actions, ...projectItems];
  }, [activeProjectKey, go, onQuickAdd, onShortcuts, onToggleTheme, projects, theme]);

  // Задачи: дебаунс-поиск, как в диалоге `/`.
  React.useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setHits([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      const result = await searchIssues(trimmed, 8);
      if (!cancelled) {
        setHits(result);
        setLoading(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setLoading(false);
    };
  }, [query, open]);

  const q = query.trim().toLowerCase();
  const filteredStatic = React.useMemo(
    () =>
      q
        ? staticItems.filter(
            (item) =>
              item.title.toLowerCase().includes(q) ||
              (item.subtitle ?? "").toLowerCase().includes(q),
          )
        : staticItems,
    [q, staticItems],
  );

  const issueItems = React.useMemo<PaletteItem[]>(
    () =>
      hits.map((hit) => ({
        id: `issue-${hit.id}`,
        section: "Задачи",
        title: hit.title,
        subtitle: `${hit.key} · ${STATUS_META[hit.status].title} · ${TYPE_META[hit.type].title}`,
        icon: <ArrowRight size={15} className="text-muted-foreground" aria-hidden />,
        run: () => go(`/tasks/${hit.key}`),
      })),
    [go, hits],
  );

  const items = React.useMemo(
    () => [...filteredStatic, ...issueItems],
    [filteredStatic, issueItems],
  );

  React.useEffect(() => {
    setActive(0);
  }, [query, items.length]);

  const execute = (item: PaletteItem | undefined) => {
    if (!item) return;
    onOpenChange(false);
    item.run();
  };

  const sections = React.useMemo(() => {
    const groups: { title: string; items: { item: PaletteItem; index: number }[] }[] = [];
    let index = 0;
    for (const item of items) {
      const last = groups[groups.length - 1];
      if (last && last.title === item.section) {
        last.items.push({ item, index });
      } else {
        groups.push({ title: item.section, items: [{ item, index }] });
      }
      index += 1;
    }
    return groups;
  }, [items]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Палитра команд"
        description="Навигация, действия, проекты и поиск по задачам."
        size="md"
        footer={
          <span className="mr-auto self-center text-xs text-muted-foreground">
            <Kbd>↑</Kbd> <Kbd>↓</Kbd> — выбор, <Kbd>Enter</Kbd> — выполнить, <Kbd>Esc</Kbd> —
            закрыть
          </span>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="relative">
            <Search
              size={15}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActive((prev) => Math.min(prev + 1, Math.max(items.length - 1, 0)));
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActive((prev) => Math.max(prev - 1, 0));
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  execute(items[active]);
                }
              }}
              placeholder="Команда, проект или задача…"
              className="h-9 w-full rounded-md border border-border bg-surface pl-8 pr-8 text-sm focus-visible:outline-2 focus-visible:outline-ring"
              aria-label="Запрос палитры команд"
            />
            {loading ? (
              <Loader2
                size={14}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground"
                aria-hidden
              />
            ) : null}
          </div>

          <div className="max-h-80 overflow-y-auto scrollbar-slim">
            {items.length === 0 ? (
              <p className="px-1 py-3 text-sm text-muted-foreground">
                Ничего не найдено по запросу «{query.trim()}».
              </p>
            ) : (
              sections.map((group) => (
                <div key={group.title} className="mb-1.5">
                  <div className="px-1 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {group.title}
                  </div>
                  <ul className="flex flex-col gap-0.5">
                    {group.items.map(({ item, index }) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onMouseEnter={() => setActive(index)}
                          onClick={() => execute(item)}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors",
                            index === active ? "bg-surface-2" : "hover:bg-surface-2",
                          )}
                        >
                          <span className="shrink-0 text-muted-foreground">{item.icon}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm">{item.title}</span>
                            {item.subtitle ? (
                              <span className="block truncate text-[11px] text-muted-foreground">
                                {item.subtitle}
                              </span>
                            ) : null}
                          </span>
                          {index === active ? (
                            <CornerDownLeft
                              size={13}
                              className="shrink-0 text-muted-foreground"
                              aria-hidden
                            />
                          ) : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
