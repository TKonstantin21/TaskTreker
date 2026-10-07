import { afterEach, describe, expect, it, vi } from "vitest";

import {
  cn,
  copyToClipboard,
  formatDateTime,
  formatDate,
  formatDueDate,
  formatMinutes,
  isOverdue,
  plainPreview,
  plural,
  relativeTime,
  todayISODate,
  truncate,
} from "@/lib/utils";

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, "clipboard", { value, configurable: true });
}

function setExecCommand(value: unknown) {
  Object.defineProperty(document, "execCommand", { value, configurable: true });
}

afterEach(() => {
  setClipboard(undefined);
  setExecCommand(undefined);
  vi.restoreAllMocks();
});

describe("cn — слияние классов tailwind", () => {
  it("последний класс одного слота выигрывает", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
    expect(cn("text-sm", "text-lg", "italic")).toBe("text-lg italic");
  });

  it("условные классы проходят через clsx", () => {
    expect(cn("p-2", { hidden: true, block: false })).toBe("p-2 hidden");
  });
});

describe("даты", () => {
  it("formatDate: пусто и мусор дают прочерк", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate(undefined)).toBe("—");
    expect(formatDate("")).toBe("—");
    expect(formatDate("не дата")).toBe("—");
    expect(formatDate(new Date(2026, 0, 5))).toBe("05.01.2026");
    expect(formatDate("2026-01-05T12:00:00")).toBe("05.01.2026");
  });

  it("formatDateTime добавляет время", () => {
    expect(formatDateTime(new Date(2026, 0, 5, 9, 5))).toBe("05.01.2026, 09:05");
    expect(formatDateTime(null)).toBe("—");
    expect(formatDateTime("не дата")).toBe("—");
  });

  it("formatDueDate: относительные подписи (SPEC 7.1.4)", () => {
    const now = new Date();
    const day = (offset: number) =>
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12, 0, 0);
    expect(formatDueDate(null)).toBe("без дедлайна");
    expect(formatDueDate("не дата")).toBe("без дедлайна");
    expect(formatDueDate(day(0))).toBe("сегодня");
    expect(formatDueDate(day(1))).toBe("завтра");
    expect(formatDueDate(day(-1))).toBe("вчера");
    expect(formatDueDate(day(3))).toBe("через 3 дн.");
    expect(formatDueDate(day(10))).toMatch(/^\d{2}\.\d{2}\.\d{4}$/);
  });

  it("isOverdue: прошедшие сутки, но не сегодня", () => {
    const now = new Date();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59);
    expect(isOverdue(null)).toBe(false);
    expect(isOverdue("не дата")).toBe(false);
    expect(isOverdue(yesterday)).toBe(true);
    expect(isOverdue(todayEnd)).toBe(false);
    expect(isOverdue(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2))).toBe(false);
  });

  it("relativeTime: вчера/недавно/дата", () => {
    expect(relativeTime(new Date(Date.now() - 30_000))).toBe("только что");
    expect(relativeTime(new Date(Date.now() - 5 * 60_000))).toBe("5 мин назад");
    expect(relativeTime(new Date(Date.now() - 3 * 3_600_000))).toBe("3 ч назад");
    expect(relativeTime(new Date(Date.now() - 2 * 86_400_000))).toBe("2 дн назад");
    expect(relativeTime(new Date(Date.now() - 30 * 86_400_000))).toMatch(
      /^\d{1,2} (янв|фев|мар|апр|май|июн|июл|авг|сен|окт|ноя|дек) \d{4}$/,
    );
  });

  it("todayISODate отдаёт YYYY-MM-DD", () => {
    expect(todayISODate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("formatMinutes и plural", () => {
  it("минуты в человекочитаемый вид", () => {
    expect(formatMinutes(null)).toBe("—");
    expect(formatMinutes(undefined)).toBe("—");
    expect(formatMinutes(0)).toBe("0 мин");
    expect(formatMinutes(45)).toBe("45 мин");
    expect(formatMinutes(60)).toBe("1 ч");
    expect(formatMinutes(90)).toBe("1 ч 30 мин");
    expect(formatMinutes(120)).toBe("2 ч");
  });

  it("склонение по правилам русского языка", () => {
    expect(plural(1, "минута", "минуты", "минут")).toBe("минута");
    expect(plural(2, "минута", "минуты", "минут")).toBe("минуты");
    expect(plural(5, "минута", "минуты", "минут")).toBe("минут");
    expect(plural(11, "минута", "минуты", "минут")).toBe("минут");
    expect(plural(14, "минута", "минуты", "минут")).toBe("минут");
    expect(plural(21, "минута", "минуты", "минут")).toBe("минута");
    expect(plural(22, "минута", "минуты", "минут")).toBe("минуты");
    expect(plural(111, "минута", "минуты", "минут")).toBe("минут");
    expect(plural(-1, "минута", "минуты", "минут")).toBe("минута");
  });
});

describe("truncate и plainPreview", () => {
  it("не трогает короткий текст", () => {
    expect(truncate("hello", 10)).toBe("hello");
  });

  it("обрезает длинный и ставит многоточие", () => {
    expect(truncate("hello world", 5)).toBe("hell…");
  });

  it("превью — первая абзаца без markdown-разметки", () => {
    expect(plainPreview(null)).toBe("");
    expect(plainPreview("")).toBe("");
    expect(plainPreview("# Заголовок")).toBe("Заголовок");
    expect(plainPreview("Первый **жирный** абзац\n\nВторой абзац")).toBe("Первый жирный абзац");
  });

  it("превью уважает лимит", () => {
    const text = "Слово ".repeat(60);
    expect(plainPreview(text, 20)).toHaveLength(20);
    expect(plainPreview(text, 20).endsWith("…")).toBe(true);
  });
});

describe("copyToClipboard", () => {
  it("использует navigator.clipboard, когда он доступен", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText });
    expect(await copyToClipboard("привет")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("привет");
  });

  it("падает в fallback с execCommand, если clipboard недоступен", async () => {
    setClipboard(undefined);
    setExecCommand(() => true);
    expect(await copyToClipboard("привет")).toBe(true);
  });

  it("возвращает false, когда ничего не работает", async () => {
    setClipboard(undefined);
    setExecCommand(undefined);
    expect(await copyToClipboard("привет")).toBe(false);
  });
});
