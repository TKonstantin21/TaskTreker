"use client";

import * as React from "react";

/**
 * Единый источник правды по горячим клавишам (SPEC 7.1.10):
 * и обработчик, и окно справки берут данные отсюда, поэтому рассинхрона нет.
 */
export type ShortcutGroup = "Навигация" | "Задачи" | "Общее";

export type Shortcut = {
  /** Комбинация в человекочитаемом виде: "n", "shift+?", "g d". */
  combo: string;
  description: string;
  group: ShortcutGroup;
};

export const SHORTCUTS: Shortcut[] = [
  { combo: "n", description: "Новая задача (быстрое добавление)", group: "Задачи" },
  { combo: "g d", description: "К дашборду (список проектов)", group: "Навигация" },
  { combo: "g p", description: "К проектам", group: "Навигация" },
  { combo: "g b", description: "К доске проекта", group: "Навигация" },
  { combo: "g l", description: "К списку задач", group: "Навигация" },
  { combo: "g s", description: "К настройкам", group: "Навигация" },
  { combo: "g r", description: "К отчётам", group: "Навигация" },
  { combo: "/", description: "Поиск по задачам", group: "Навигация" },
  { combo: "j", description: "Следующая строка в списке", group: "Задачи" },
  { combo: "k", description: "Предыдущая строка в списке", group: "Задачи" },
  { combo: "x", description: "Отметить строку в списке", group: "Задачи" },
  { combo: "1–5", description: "Статус сфокусированной карточки", group: "Задачи" },
  { combo: "e", description: "Редактировать заголовок задачи", group: "Задачи" },
  { combo: "mod+k", description: "Палитра команд", group: "Общее" },
  { combo: "shift+?", description: "Справка по горячим клавишам", group: "Общее" },
  { combo: "t", description: "Переключить тему", group: "Общее" },
  { combo: "escape", description: "Закрыть панель, модалку или превью", group: "Общее" },
];

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable ||
    target.getAttribute("role") === "textbox"
  );
}

/** Строит строковое представление комбинации: "mod+shift+k", "n", "escape". */
export function comboFromEvent(event: KeyboardEvent): string | null {
  if (["Control", "Meta", "Shift", "Alt"].includes(event.key)) return null;

  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push("mod");
  if (event.shiftKey && event.key.length > 1) parts.push("shift");
  if (event.altKey) parts.push("alt");

  const key = event.key.toLowerCase();
  parts.push(key === " " ? "space" : key);
  return parts.join("+");
}

export type HotkeyMap = Record<string, (event: KeyboardEvent) => void>;

/**
 * Подписка на горячие клавиши.
 * - Сочетания без модификатора игнорируются, если фокус в поле ввода.
 * - Двухклавишные комбинации вида "g d" поддерживаются.
 */
export function useHotkeys(map: HotkeyMap, enabled = true) {
  const mapRef = React.useRef(map);
  mapRef.current = map;

  React.useEffect(() => {
    if (!enabled) return;

    let chordPrefix: string | null = null;
  let resetTimer: ReturnType<typeof setTimeout> | null = null;

    const resetChord = () => {
      chordPrefix = null;
      if (resetTimer) clearTimeout(resetTimer);
      resetTimer = null;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const combo = comboFromEvent(event);
      if (!combo) return;

      if (isEditableTarget(event.target) && !combo.includes("mod")) {
        resetChord();
        return;
      }

      if (chordPrefix) {
        const full = `${chordPrefix} ${combo}`;
        resetChord();
        const handler = mapRef.current[full];
        if (handler) {
          event.preventDefault();
          handler(event);
          return;
        }
        return;
      }

      // Первая клавиша двухклавишной комбинации: в карте есть ключ вида "g d".
      const next = Object.keys(mapRef.current).find(
        (key) => key.includes(" ") && key.startsWith(`${combo} `),
      );
      if (next) {
        chordPrefix = combo;
        if (resetTimer) clearTimeout(resetTimer);
        resetTimer = setTimeout(resetChord, 1500);
        return;
      }

      const handler = mapRef.current[combo];
      if (handler) {
        event.preventDefault();
        handler(event);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (resetTimer) clearTimeout(resetTimer);
    };
  }, [enabled]);
}

/** Человекочитаемое отображение сочетания для подсказок. */
export function formatCombo(combo: string): string {
  return combo
    .split(" ")
    .map((part) =>
      part
        .split("+")
        .map((piece) => {
          if (piece === "mod") return "Ctrl";
          if (piece === "shift") return "Shift";
          if (piece === "alt") return "Alt";
          if (piece === "escape") return "Esc";
          if (piece === "enter") return "Enter";
          return piece.length === 1 ? piece.toUpperCase() : piece[0]?.toUpperCase() + piece.slice(1);
        })
        .join("+"),
    )
    .join(" → ");
}

export function groupShortcuts() {
  const groups = new Map<ShortcutGroup, Shortcut[]>();
  for (const shortcut of SHORTCUTS) {
    const list = groups.get(shortcut.group) ?? [];
    list.push(shortcut);
    groups.set(shortcut.group, list);
  }
  return groups;
}