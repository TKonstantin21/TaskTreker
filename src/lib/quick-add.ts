import type { IssueTypeCode, PriorityCode } from "./constants";
import { PRIORITIES, ISSUE_TYPES } from "./constants";
import { normalizeLabelName } from "./labels";

export type QuickTokenKind =
  | "project"
  | "label"
  | "priority"
  | "date"
  | "estimate"
  | "type"
  | "forceBacklog";

export type QuickToken = {
  kind: QuickTokenKind;
  /** Текст токена без маркера. */
  value: string;
  /** Значение, которое будет применено (нормализованное). */
  resolved: string;
  start: number;
  end: number;
};

export type QuickAddResult = {
  title: string;
  description: string | null;
  type: IssueTypeCode;
  priority: PriorityCode;
  labels: string[];
  /** Дата в формате YYYY-MM-DD, локальная. */
  dueDate: string | null;
  estimateMin: number | null;
  /** Строка, по которой ищем проект: сначала ключ, потом название. */
  projectQuery: string | null;
  /** Токен #! — создать сразу в бэклоге. */
  forceBacklog: boolean;
  tokens: QuickToken[];
};

export type QuickAddError = { message: string };

export type QuickAddParse = { ok: true; value: QuickAddResult } | { ok: false; error: QuickAddError };

const TYPE_ALIASES: Record<string, IssueTypeCode> = {
  TASK: "TASK",
  ЗАДАЧА: "TASK",
  FEATURE: "FEATURE",
  ФИЧА: "FEATURE",
  BUG: "BUG",
  БАГ: "BUG",
  CHORE: "CHORE",
  РЕГЛАМЕНТНАЯ: "CHORE",
};

const WEEKDAYS: Record<string, number> = {
  пн: 1,
  понедельник: 1,
  вт: 2,
  вторник: 2,
  ср: 3,
  среда: 3,
  чт: 4,
  четверг: 4,
  пт: 5,
  пятница: 5,
  сб: 6,
  суббота: 6,
  вс: 0,
  воскресенье: 0,
};

/** Локальная дата -> YYYY-MM-DD (без сдвига часового пояса). */
export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(base: Date, days: number): Date {
  const result = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  result.setDate(result.getDate() + days);
  return result;
}

/**
 * Разбор дат из токена @дата (SPEC 6.5):
 * YYYY-MM-DD | DD-MM | +N | сегодня | завтра | пн..вс
 */
export function parseQuickDate(raw: string, now: Date = new Date()): string | null {
  const value = raw.trim().toLowerCase();
  if (value.length === 0) return null;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (iso) {
    const [, y, m, d] = iso;
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    return isRealDate(date, Number(y), Number(m), Number(d)) ? toISODate(date) : null;
  }

  const dayMonth = /^(\d{1,2})-(\d{1,2})$/.exec(value);
  if (dayMonth) {
    const [, d, m] = dayMonth;
    const year = now.getFullYear();
    let date = new Date(year, Number(m) - 1, Number(d));
    if (date < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      date = new Date(year + 1, Number(m) - 1, Number(d));
    }
    return isRealDate(date, year, Number(m), Number(d)) ? toISODate(date) : null;
  }

  const relative = /^\+(\d{1,3})$/.exec(value);
  if (relative) return toISODate(addDays(now, Number(relative[1])));

  if (value === "сегодня") return toISODate(now);
  if (value === "завтра") return toISODate(addDays(now, 1));

  const weekday = WEEKDAYS[value];
  if (weekday !== undefined) {
    const current = now.getDay();
    const delta = (weekday - current + 7) % 7 || 7;
    return toISODate(addDays(now, delta));
  }

  return null;
}

function isRealDate(date: Date, year: number, month: number, day: number): boolean {
  return (
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  );
}

function isIsoLike(value: string): boolean {
  return /^[+-]?\d/.test(value);
}

/**
 * Разбор строки быстрого создания (SPEC 6.5).
 * Неизвестные токены остаются в названии — как в Todoist.
 */
export function parseQuickAdd(input: string, now: Date = new Date()): QuickAddParse {
  const text = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // "--" отделяет многострочное описание.
  const separatorMatch = /(^|\n|\s)--(\s|$)/.exec(text);
  const titlePart = separatorMatch ? text.slice(0, separatorMatch.index) : text;
  const descriptionRaw = separatorMatch
    ? text.slice(separatorMatch.index + separatorMatch[0].length)
    : "";

  const description = descriptionRaw.trim();

  // ТокеныtitlePart со смещениями для подсветки в поле ввода.
  const tokens: QuickToken[] = [];
  const titleWords: string[] = [];
  let type: IssueTypeCode = "TASK";
  let priority: PriorityCode = "MEDIUM";
  let dueDate: string | null = null;
  let estimateMin: number | null = null;
  let projectQuery: string | null = null;
  let forceBacklog = false;
  const labels: string[] = [];

  const push = (kind: QuickTokenKind, value: string, resolved: string, start: number, end: number) => {
    tokens.push({ kind, value, resolved, start, end });
  };

  let cursor = 0;
  while (cursor < titlePart.length) {
    while (cursor < titlePart.length && /\s/.test(titlePart[cursor] as string)) cursor += 1;
    if (cursor >= titlePart.length) break;

    const start = cursor;
    while (cursor < titlePart.length && !/\s/.test(titlePart[cursor] as string)) cursor += 1;
    const end = cursor;
    const word = titlePart.slice(start, end);

    if (word === "#!") {
      forceBacklog = true;
      push("forceBacklog", word, "backlog", start, end);
      continue;
    }

    if (word.startsWith("#")) {
      const normalized = normalizeLabelName(word);
      if (normalized) {
        if (!labels.includes(normalized)) labels.push(normalized);
        push("label", word, normalized, start, end);
        continue;
      }
      titleWords.push(word);
      continue;
    }

    if (word.startsWith("!")) {
      const candidate = word.slice(1).toUpperCase();
      if ((PRIORITIES as readonly string[]).includes(candidate)) {
        priority = candidate as PriorityCode;
        push("priority", word, priority, start, end);
        continue;
      }
      titleWords.push(word);
      continue;
    }

    if (word.startsWith("?")) {
      const raw = word.slice(1);
      if (/^\d{1,5}$/.test(raw)) {
        const minutes = Math.max(0, Math.floor(Number(raw) / 5) * 5);
        estimateMin = minutes;
        push("estimate", word, String(minutes), start, end);
        continue;
      }
      titleWords.push(word);
      continue;
    }

    if (word.startsWith("@")) {
      const raw = word.slice(1);
      const date = isIsoLike(raw) || WEEKDAYS[raw.toLowerCase()] !== undefined ? parseQuickDate(raw, now) : null;
      if (date) {
        dueDate = date;
        push("date", word, date, start, end);
        continue;
      }
      const named = raw.replace(/\s+/g, " ").trim();
      if (named.length > 0) {
        projectQuery = named;
        push("project", word, named, start, end);
        continue;
      }
      titleWords.push(word);
      continue;
    }

    const typeKey = word.toUpperCase();
    const alias = TYPE_ALIASES[typeKey];
    if (alias && (ISSUE_TYPES as readonly string[]).includes(alias)) {
      type = alias;
      push("type", word, alias, start, end);
      continue;
    }

    titleWords.push(word);
  }

  const title = titleWords.join(" ").trim();

  if (title.length === 0) {
    return {
      ok: false,
      error: { message: "Введите название задачи" },
    };
  }
  if (title.length > 200) {
    return { ok: false, error: { message: "Название длиннее 200 символов" } };
  }

  return {
    ok: true,
    value: {
      title,
      description: description.length > 0 ? description : null,
      type,
      priority,
      labels,
      dueDate,
      estimateMin,
      projectQuery,
      forceBacklog,
      tokens,
    },
  };
}

/** Минимальная форма шаблона для сборки строки быстрого добавления. */
export type QuickAddTemplateLike = {
  title: string;
  body?: string | null;
  type?: string | null;
  labels?: readonly string[];
};

/**
 * Строка быстрого добавления из шаблона (SPEC 7.3.4):
 * `title #labels TYPE -- body`. Разбор вернёт те же заголовок, метки,
 * тип и описание, что и у шаблона.
 */
export function templateToQuickAddLine(template: QuickAddTemplateLike): string {
  const parts: string[] = [template.title.replace(/\s+/g, " ").trim()];
  for (const raw of template.labels ?? []) {
    const label = normalizeLabelName(raw);
    if (label) parts.push(`#${label}`);
  }
  const typeKey = (template.type ?? "").trim().toUpperCase();
  if (typeKey.length > 0 && TYPE_ALIASES[typeKey]) parts.push(typeKey);
  const body = (template.body ?? "").trim();
  if (body.length > 0) parts.push(`-- ${body}`);
  return parts.join(" ");
}

/** Человеческое описание распознанных токенов для предпросмотра. */
export function describeTokens(result: QuickAddResult): string[] {
  const parts: string[] = [];
  if (result.projectQuery) parts.push(`Проект: ${result.projectQuery}`);
  if (result.labels.length > 0) parts.push(`Метки: ${result.labels.join(", ")}`);
  if (result.priority !== "MEDIUM") parts.push(`Приоритет: ${result.priority}`);
  if (result.type !== "TASK") parts.push(`Тип: ${result.type}`);
  if (result.dueDate) parts.push(`Дедлайн: ${result.dueDate}`);
  if (result.estimateMin !== null) parts.push(`Оценка: ${result.estimateMin} мин`);
  if (result.forceBacklog) parts.push("В бэклог");
  return parts;
}