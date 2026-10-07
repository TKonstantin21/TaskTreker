import { fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  SHORTCUTS,
  comboFromEvent,
  formatCombo,
  groupShortcuts,
  isEditableTarget,
  useHotkeys,
} from "@/lib/keyboard";

function key(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent("keydown", init);
}

describe("comboFromEvent", () => {
  it("простая клавиша и модификаторы", () => {
    expect(comboFromEvent(key({ key: "n" }))).toBe("n");
    expect(comboFromEvent(key({ key: "k", ctrlKey: true }))).toBe("mod+k");
    expect(comboFromEvent(key({ key: "k", metaKey: true }))).toBe("mod+k");
    expect(comboFromEvent(key({ key: "k", altKey: true }))).toBe("alt+k");
    expect(comboFromEvent(key({ key: "K", shiftKey: true, ctrlKey: true }))).toBe("mod+k");
  });

  it("shift добавляется только к многосимвольным клавишам", () => {
    expect(comboFromEvent(key({ key: "?", shiftKey: true }))).toBe("?");
    expect(comboFromEvent(key({ key: "K", shiftKey: true, ctrlKey: true }))).toBe("mod+k");
    expect(comboFromEvent(key({ key: "ArrowUp", shiftKey: true, ctrlKey: true }))).toBe("mod+shift+arrowup");
    expect(comboFromEvent(key({ key: "Escape", shiftKey: true }))).toBe("shift+escape");
  });

  it("сам модификатор и пробел обрабатываются отдельно", () => {
    expect(comboFromEvent(key({ key: "Control" }))).toBeNull();
    expect(comboFromEvent(key({ key: "Shift" }))).toBeNull();
    expect(comboFromEvent(key({ key: " " }))).toBe("space");
  });
});

describe("isEditableTarget (не мешаем вводу в полях)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("распознаёт поля ввода и contenteditable", () => {
    const input = document.createElement("input");
    const textarea = document.createElement("textarea");
    const select = document.createElement("select");
    const editable = document.createElement("div");
    // jsdom не реализует contenteditable — подставляем значение напрямую
    Object.defineProperty(editable, "isContentEditable", { value: true });
    const role = document.createElement("div");
    role.setAttribute("role", "textbox");
    document.body.append(input, textarea, select, editable, role);

    expect(isEditableTarget(input)).toBe(true);
    expect(isEditableTarget(textarea)).toBe(true);
    expect(isEditableTarget(select)).toBe(true);
    expect(isEditableTarget(editable)).toBe(true);
    expect(isEditableTarget(role)).toBe(true);
  });

  it("обычный элемент и null — не поле ввода", () => {
    const div = document.createElement("div");
    document.body.append(div);
    expect(isEditableTarget(div)).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe("formatCombo — человекочитаемые подсказки", () => {
  it("форматирует модификаторы, строчные и двухклавишные", () => {
    expect(formatCombo("n")).toBe("N");
    expect(formatCombo("g d")).toBe("G → D");
    expect(formatCombo("mod+shift+k")).toBe("Ctrl+Shift+K");
    expect(formatCombo("alt+enter")).toBe("Alt+Enter");
    expect(formatCombo("escape")).toBe("Esc");
    expect(formatCombo("space")).toBe("Space");
  });
});

describe("groupShortcuts — справка без рассинхрона", () => {
  it("группирует все объявленные сочетания", () => {
    const groups = groupShortcuts();
    const total = [...groups.values()].reduce((sum, list) => sum + list.length, 0);
    expect(total).toBe(SHORTCUTS.length);
    expect([...groups.keys()].sort()).toEqual(["Задачи", "Общее", "Навигация"].sort());
  });

  it("сочетания уникальны", () => {
    const combos = SHORTCUTS.map((shortcut) => shortcut.combo);
    expect(new Set(combos).size).toBe(combos.length);
  });
});

describe("useHotkeys", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
  });

  it("вызывает обработчик на обычную клавишу", () => {
    const handler = vi.fn();
    renderHook(() => useHotkeys({ n: handler }));
    fireEvent.keyDown(document.body, { key: "n" });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("не срабатывает на клавишу, когда фокус в поле ввода", () => {
    const handler = vi.fn();
    renderHook(() => useHotkeys({ n: handler }));
    const input = document.createElement("input");
    document.body.append(input);
    fireEvent.keyDown(input, { key: "n" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("модификаторная комбинация работает и из поля ввода", () => {
    const handler = vi.fn();
    renderHook(() => useHotkeys({ "mod+k": handler }));
    const input = document.createElement("input");
    document.body.append(input);
    fireEvent.keyDown(input, { key: "k", ctrlKey: true });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("поддерживает двухклавишные комбинации вида g d", () => {
    const handler = vi.fn();
    renderHook(() => useHotkeys({ "g d": handler }));

    fireEvent.keyDown(document.body, { key: "g" });
    expect(handler).not.toHaveBeenCalled();

    fireEvent.keyDown(document.body, { key: "d" });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("неверная вторая клавиша сбрасывает префикс", () => {
    const handler = vi.fn();
    renderHook(() => useHotkeys({ "g d": handler }));

    fireEvent.keyDown(document.body, { key: "g" });
    fireEvent.keyDown(document.body, { key: "x" });
    fireEvent.keyDown(document.body, { key: "d" });

    expect(handler).not.toHaveBeenCalled();
  });

  it("enabled=false отключает подписку", () => {
    const handler = vi.fn();
    renderHook(() => useHotkeys({ n: handler }, false));
    fireEvent.keyDown(document.body, { key: "n" });
    expect(handler).not.toHaveBeenCalled();
  });
});
