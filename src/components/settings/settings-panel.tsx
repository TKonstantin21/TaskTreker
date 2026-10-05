"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Monitor, Moon, Palette, Sun, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Popover, PopoverContent, PopoverTrigger, MenuItem, MenuLabel } from "@/components/ui/popover";
import { useToast } from "@/components/ui/toast";
import { ChangePasswordForm } from "@/components/auth/change-password-form";
import { actionDeleteLabel, actionUpdateLabel, actionUpdateSettings } from "@/app/actions";
import { SORT_OPTIONS, type SortValue } from "@/lib/filter-params";
import type { LabelDto } from "@/server/services/labels";

export function SettingsPanel({
  settings,
  labels,
  projectOptions,
}: {
  settings: {
    theme: "system" | "light" | "dark";
    compactCards: boolean;
    boardSort: string | null;
    defaultProjectId: string | null;
  };
  labels: LabelDto[];
  projectOptions: { id: string; key: string; name: string }[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [theme, setTheme] = React.useState(settings.theme);
  const [compact, setCompact] = React.useState(settings.compactCards);
  const [sort, setSort] = React.useState<SortValue>(
    (settings.boardSort as SortValue | null) ?? "manual",
  );
  const [defaultProjectId, setDefaultProjectId] = React.useState(settings.defaultProjectId ?? "");
  const [busy, setBusy] = React.useState(false);

  const save = async (patch: Record<string, unknown>, message: string) => {
    setBusy(true);
    const result = await actionUpdateSettings(patch);
    setBusy(false);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Не сохранено", description: result.error });
      return;
    }
    toast.push({ tone: "success", title: message });
    router.refresh();
  };

  const chooseTheme = (next: "system" | "light" | "dark") => {
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    void save({ theme: next }, `Тема: ${next === "system" ? "системная" : next === "dark" ? "тёмная" : "светлая"}`);
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 pb-16">
      <section className="rounded-lg border border-border bg-surface">
        <header className="border-b border-border px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Palette size={14} aria-hidden />
            Интерфейс
          </h2>
        </header>
        <div className="flex flex-col gap-4 p-4">
          <Row label="Тема" hint="Мгновенно применяется ко всем страницам">
            <div className="flex overflow-hidden rounded-md border border-border">
              <ThemeButton icon={Monitor} active={theme === "system"} onClick={() => chooseTheme("system")} label="Системная" />
              <ThemeButton icon={Sun} active={theme === "light"} onClick={() => chooseTheme("light")} label="Светлая" className="border-l border-border" />
              <ThemeButton icon={Moon} active={theme === "dark"} onClick={() => chooseTheme("dark")} label="Тёмная" className="border-l border-border" />
            </div>
          </Row>

          <Row label="Компактные карточки" hint="Меньше высота на доске, больше задач на экране">
            <Button
              variant={compact ? "primary" : "outline"}
              size="sm"
              disabled={busy}
              onClick={() => {
                const next = !compact;
                setCompact(next);
                void save({ compactCards: next }, next ? "Компактный режим включён" : "Компактный режим выключен");
              }}
            >
              {compact ? "Включено" : "Выключено"}
            </Button>
          </Row>

          <Row label="Сортировка по умолчанию" hint="Применяется к доске и списку новых сессий">
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-surface px-2 text-sm hover:bg-surface-2"
                >
                  {SORT_OPTIONS.find((option) => option.value === sort)?.label ?? "Вручную"}
                </button>
              </PopoverTrigger>
              <PopoverContent className="min-w-56">
                <MenuLabel>Сортировка</MenuLabel>
                {SORT_OPTIONS.map((option) => (
                  <MenuItem
                    key={option.value}
                    active={option.value === sort}
                    onClick={() => {
                      setSort(option.value);
                      void save(
                        { boardSort: option.value === "manual" ? null : option.value },
                        `Сортировка: ${option.label}`,
                      );
                    }}
                  >
                    {option.label}
                  </MenuItem>
                ))}
              </PopoverContent>
            </Popover>
          </Row>

          <Row label="Проект по умолчанию" hint="Открывается при переходе на «/»">
            <select
              value={defaultProjectId}
              onChange={(event) => {
                const value = event.target.value || null;
                setDefaultProjectId(event.target.value);
                void save({ defaultProjectId: value }, "Проект по умолчанию сохранён");
              }}
              disabled={busy}
              className="h-8 rounded-md border border-border bg-surface px-2 text-sm"
              aria-label="Проект по умолчанию"
            >
              <option value="">Не выбран</option>
              {projectOptions.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.key} · {project.name}
                </option>
              ))}
            </select>
          </Row>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-surface">
        <header className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">Пароль</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            После смены пароля все активные сессии обрываются — потребуется повторный вход.
          </p>
        </header>
        <ChangePasswordForm />
      </section>

      <section className="rounded-lg border border-border bg-surface">
        <header className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">Метки</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Удаление метки снимает её со всех задач — это необратимо для связей.
          </p>
        </header>
        {labels.length === 0 ? (
          <EmptyState
            className="p-6"
            title="Меток пока нет"
            description="Создайте метку из панели меток в карточке задачи — они появятся здесь."
          />
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {labels.map((label) => (
              <LabelRow key={label.id} label={label} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {children}
    </div>
  );
}

function ThemeButton({
  icon: Icon,
  active,
  onClick,
  label,
  className,
}: {
  icon: React.ComponentType<{ size?: number | string; className?: string }>;
  active: boolean;
  onClick: () => void;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-pressed={active}
      className={[
        "inline-flex h-8 items-center gap-1.5 px-2.5 text-sm",
        active ? "bg-surface-2 font-medium text-accent" : "text-muted-foreground hover:bg-surface-2",
        className ?? "",
      ].join(" ")}
    >
      <Icon size={13} />
      {label}
    </button>
  );
}

function LabelRow({ label }: { label: LabelDto }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = React.useState(label.name);
  const [color, setColor] = React.useState(label.color);
  const [busy, setBusy] = React.useState(false);

  const save = async () => {
    setBusy(true);
    const result = await actionUpdateLabel(label.id, { name: name.trim(), color });
    setBusy(false);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Метка не обновлена", description: result.error });
      return;
    }
    toast.push({ tone: "success", title: `Метка «${result.data.name}» сохранена` });
    router.refresh();
  };

  const remove = async () => {
    const confirmed = window.confirm(
      `Удалить метку «${label.name}»? Она исчезнет с ${label.issueCount} задач.`,
    );
    if (!confirmed) return;
    const result = await actionDeleteLabel(label.id);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Не удалось удалить", description: result.error });
      return;
    }
    toast.push({
      tone: "success",
      title: `Метка «${result.data.name}» удалена`,
      description: `Снята с ${result.data.detached} задач`,
    });
    router.refresh();
  };

  return (
    <li className="flex flex-wrap items-center gap-2 px-4 py-2.5">
      <input
        type="color"
        value={color}
        onChange={(event) => setColor(event.target.value)}
        aria-label={`Цвет метки ${label.name}`}
        className="h-7 w-9 shrink-0 cursor-pointer rounded border border-border bg-transparent"
      />
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void save();
          }
        }}
        aria-label={`Имя метки ${label.name}`}
        className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2 text-sm"
      />
      <Badge color={color}>{label.issueCount}</Badge>
      <Button variant="ghost" size="sm" onClick={save} disabled={busy || name.trim().length === 0}>
        Сохранить
      </Button>
      <Button variant="ghost" size="icon" onClick={remove} title={`Удалить ${label.name}`}>
        <Trash2 size={14} />
      </Button>
    </li>
  );
}