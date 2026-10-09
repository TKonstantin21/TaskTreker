"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  FolderKanban,
  LayoutDashboard,
  Settings,
  Plus,
  Search,
  Keyboard,
  Command,
  Sun,
  Moon,
  Menu,
  X,
  Archive,
  PanelLeft,
  LogOut,
  BarChart3,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useHotkeys } from "@/lib/keyboard";
import { useTheme } from "@/components/layout/theme";
import { QuickAddModal } from "@/components/issue/quick-add-modal";
import { SearchDialog } from "@/components/search/search-dialog";
import { CommandPalette } from "@/components/search/command-palette";
import { ShortcutsDialog } from "@/components/layout/shortcuts-dialog";
import { OfflineIndicator } from "@/components/offline/offline-indicator";
import { actionLogout } from "@/app/actions/auth";

export type ShellProject = {
  id: string;
  key: string;
  name: string;
  color: string;
  archived: boolean;
  openCount: number;
  overdueCount: number;
};

export type ShellLabel = { id: string; name: string; color: string; issueCount: number };

/** Каркас приложения: сайдбар, шапка, глобальные горячие клавиши (SPEC 8). */
export function AppShell({
  user,
  projects,
  labels,
  defaultProjectId,
  children,
}: {
  user: { name: string; email: string };
  projects: ShellProject[];
  labels: ShellLabel[];
  defaultProjectId: string | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { resolved, setTheme } = useTheme();

  const [quickAddOpen, setQuickAddOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [navCollapsed, setNavCollapsed] = React.useState(false);

  const activeProjectKey = React.useMemo(() => {
    const match = /^\/projects\/([A-Za-z0-9]+)/.exec(pathname);
    return match?.[1]?.toUpperCase() ?? null;
  }, [pathname]);

  const defaultProject = React.useMemo(() => {
    if (!defaultProjectId) return null;
    return projects.find((p) => p.id === defaultProjectId) ?? null;
  }, [projects, defaultProjectId]);

  // Метка — это фильтр доски/списка (SPEC 7.1.6), а не отдельный раздел, поэтому
  // клик ведёт на доску: активного проекта, иначе проекта по умолчанию.
  const labelProjectKey = React.useMemo(
    () => activeProjectKey ?? defaultProject?.key ?? projects[0]?.key ?? null,
    [activeProjectKey, defaultProject, projects],
  );

  const hotkeys = React.useMemo(
    () => ({
      n: () => setQuickAddOpen(true),
      "/": () => setSearchOpen(true),
      "mod+k": () => setPaletteOpen((prev) => !prev),
      "shift+?": () => setShortcutsOpen((prev) => !prev),
      t: () => setTheme(resolved === "dark" ? "light" : "dark"),
      "g d": () => router.push("/dashboard"),
      "g p": () => router.push("/dashboard"),
      "g r": () => router.push("/reports"),
      "g s": () => router.push("/settings"),
      "g b": () => {
        if (activeProjectKey) router.push(`/projects/${activeProjectKey}`);
      },
      "g l": () => {
        if (activeProjectKey) router.push(`/projects/${activeProjectKey}/list`);
      },
    }),
    [router, setTheme, resolved, activeProjectKey],
  );

  useHotkeys(hotkeys);

  React.useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  return (
    <div className="flex min-h-dvh bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[70] focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-sm"
      >
        Перейти к содержимому
      </a>

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex flex-col border-r border-border bg-surface transition-[width,transform] duration-150",
          "w-64 shrink-0 lg:static lg:translate-x-0",
          navCollapsed ? "lg:w-16" : "lg:w-64",
          mobileNavOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-14 items-center gap-2 border-b border-border px-3">
          <Link href="/dashboard" className="flex min-w-0 items-center gap-2">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-accent text-[13px] font-bold text-accent-foreground">
              TT
            </span>
            {!navCollapsed ? (
              <span className="truncate text-sm font-semibold">TaskTreker</span>
            ) : null}
          </Link>
          <button
            type="button"
            aria-label="Закрыть меню"
            onClick={() => setMobileNavOpen(false)}
            className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-surface-2 lg:hidden"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="scrollbar-slim flex-1 overflow-y-auto px-2 py-3">
          <NavLink href="/dashboard" icon={LayoutDashboard} active={pathname === "/dashboard"} collapsed={navCollapsed}>
            Проекты
          </NavLink>
          <NavLink href="/reports" icon={BarChart3} active={pathname === "/reports"} collapsed={navCollapsed}>
            Отчёты
          </NavLink>

          {!navCollapsed ? (
            <div className="mt-4">
              <div className="mb-1 flex items-center justify-between px-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Проекты
                </span>
                <Link
                  href="/dashboard?new=1"
                  aria-label="Новый проект"
                  className="rounded p-0.5 text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                >
                  <Plus size={14} />
                </Link>
              </div>
              <ul className="flex flex-col gap-0.5">
                {projects.length === 0 ? (
                  <li className="px-2 py-1.5 text-xs text-muted-foreground">
                    Проектов пока нет
                  </li>
                ) : (
                  projects.map((project) => (
                    <li key={project.id}>
                      <ProjectLink
                        project={project}
                        active={activeProjectKey === project.key}
                        onNavigate={() => setMobileNavOpen(false)}
                      />
                    </li>
                  ))
                )}
              </ul>
            </div>
          ) : null}

          {!navCollapsed && labels.length > 0 ? (
            <div className="mt-5">
              <div className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Метки
              </div>
              <ul className="flex flex-wrap gap-1 px-2">
                {labels.slice(0, 14).map((label) => {
                  const className =
                    "flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[11px] hover:bg-surface-2";
                  const chip = (
                    <>
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: label.color }}
                        aria-hidden
                      />
                      {label.name}
                    </>
                  );
                  return (
                    <li key={label.id}>
                      {labelProjectKey ? (
                        <Link
                          href={`/projects/${labelProjectKey}?label=${encodeURIComponent(label.name)}`}
                          className={className}
                          style={{ color: label.color }}
                          title={`Показать задачи с меткой «${label.name}»`}
                        >
                          {chip}
                        </Link>
                      ) : (
                        <span className={className} style={{ color: label.color }}>
                          {chip}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </nav>

        <div className="border-t border-border p-2">
          <NavLink href="/settings" icon={Settings} active={pathname === "/settings"} collapsed={navCollapsed}>
            Настройки
          </NavLink>
          {!navCollapsed ? (
            <div className="mt-2 flex items-center gap-2 rounded-md px-2 py-1.5">
              <span
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-medium text-muted-foreground"
                aria-hidden
              >
                {user.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{user.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
              </span>
              <form action={actionLogout}>
                <Button type="submit" variant="ghost" size="icon" aria-label="Выйти" title="Выйти">
                  <LogOut size={15} />
                </Button>
              </form>
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => setNavCollapsed((prev) => !prev)}
            className="mt-0.5 hidden w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-surface-2 hover:text-foreground lg:flex"
            aria-label={navCollapsed ? "Развернуть меню" : "Свернуть меню"}
          >
            <PanelLeft size={15} className={cn("shrink-0", navCollapsed && "rotate-180")} />
            {!navCollapsed ? "Свернуть" : null}
          </button>
        </div>
      </aside>

      {mobileNavOpen ? (
        <button
          type="button"
          aria-label="Закрыть меню"
          onClick={() => setMobileNavOpen(false)}
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
        />
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-surface/95 px-3 backdrop-blur">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Открыть меню"
            onClick={() => setMobileNavOpen(true)}
          >
            <Menu size={17} />
          </Button>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-surface-2 px-2.5 text-sm text-muted-foreground transition-colors hover:border-ring/40 sm:max-w-md"
          >
            <Search size={14} className="shrink-0" aria-hidden />
            <span className="truncate">Поиск задач…</span>
            <kbd className="ml-auto hidden shrink-0 rounded border border-border px-1 font-mono text-[10px] sm:inline">
              /
            </kbd>
          </button>

          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Палитра команд (Ctrl+K)"
              title="Палитра команд — Ctrl+K"
              onClick={() => setPaletteOpen(true)}
            >
              <Command size={16} />
            </Button>
            <Button variant="primary" size="sm" onClick={() => setQuickAddOpen(true)}>
              <Plus size={15} />
              <span className="hidden sm:inline">Новая задача</span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Справка по горячим клавишам"
              onClick={() => setShortcutsOpen(true)}
            >
              <Keyboard size={16} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label={resolved === "dark" ? "Светлая тема" : "Тёмная тема"}
              onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}
            >
              {resolved === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </Button>
          </div>
        </header>

        <OfflineIndicator />

        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>

      <QuickAddModal
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        defaultProject={defaultProject ? { id: defaultProject.id, key: defaultProject.key, name: defaultProject.name } : null}
        projects={projects.map((p) => ({ id: p.id, key: p.key, name: p.name }))}
      />
      <SearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        projects={projects.map((p) => ({
          key: p.key,
          name: p.name,
          color: p.color,
          archived: p.archived,
        }))}
        activeProjectKey={activeProjectKey}
        theme={resolved === "dark" ? "dark" : "light"}
        onQuickAdd={() => setQuickAddOpen(true)}
        onToggleTheme={() => setTheme(resolved === "dark" ? "light" : "dark")}
        onShortcuts={() => setShortcutsOpen(true)}
      />
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </div>
  );
}

function NavLink({
  href,
  icon: Icon,
  active,
  collapsed,
  children,
}: {
  href: string;
  icon: typeof FolderKanban;
  active: boolean;
  collapsed: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? String(children) : undefined}
      className={cn(
        "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors",
        active ? "bg-surface-2 font-medium" : "text-muted-foreground hover:bg-surface-2 hover:text-foreground",
      )}
    >
      <Icon size={15} className="shrink-0" aria-hidden />
      {!collapsed ? <span className="truncate">{children}</span> : null}
    </Link>
  );
}

function ProjectLink({
  project,
  active,
  onNavigate,
}: {
  project: ShellProject;
  active: boolean;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={project.archived ? "/dashboard" : `/projects/${project.key}`}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      title={`${project.key} · ${project.name}`}
      className={cn(
        "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors",
        active ? "bg-surface-2 font-medium" : "hover:bg-surface-2",
      )}
    >
      <span
        className="h-2.5 w-2.5 shrink-0 rounded-sm"
        style={{ backgroundColor: project.color }}
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-mono text-[11px] text-muted-foreground">{project.key}</span>{" "}
        <span className="text-sm">{project.name}</span>
      </span>
      {project.archived ? <Archive size={12} className="shrink-0 text-muted-foreground" aria-label="В архиве" /> : null}
      {!project.archived && project.openCount > 0 ? (
        <span className="shrink-0 rounded bg-surface-2 px-1 text-[11px] text-muted-foreground">
          {project.openCount}
        </span>
      ) : null}
      {!project.archived && project.overdueCount > 0 ? (
        <span className="shrink-0 rounded bg-danger/15 px-1 text-[11px] font-medium text-danger">
          {project.overdueCount}
        </span>
      ) : null}
    </Link>
  );
}