/**
 * Повторяющиеся задачи (SPEC 7.3.5): расчёт периента, даты следующего
 * создания и ключ идемпотентности. Только чистые функции.
 */

export const FREQUENCIES = ["DAILY", "WEEKLY", "MONTHLY"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const FREQUENCY_TITLES: Record<Frequency, string> = {
  DAILY: "Каждый день",
  WEEKLY: "По неделям",
  MONTHLY: "По месяцам",
};

export type RecurringRuleLike = {
  frequency: string;
  interval: number;
  /** Дни недели 0..6 (вс–сб? — 0=воскресенье, JS getDay) для WEEKLY. */
  weekdays: string;
  nextAt: Date | string;
  lastPeriod: string | null;
};

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/** Локальная дата без времени — все сравнения дат в правилах идентичны дням. */
function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function toKeyPart(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** ISO-неделя (число недели и год) — для ключа периода WEEKLY. */
export function isoWeek(date: Date): { year: number; week: number } {
  const local = startOfDay(date);
  // Четверг этой недели определяет год ISO-недели.
  const day = (local.getDay() + 6) % 7; // 0 = понедельник
  local.setDate(local.getDate() - day + 3);
  const year = local.getFullYear();
  const firstThursday = new Date(year, 0, 4);
  const firstDay = (firstThursday.getDay() + 6) % 7;
  firstThursday.setDate(firstThursday.getDate() - firstDay + 3);
  const week = 1 + Math.round((local.getTime() - firstThursday.getTime()) / (7 * 86_400_000));
  return { year, week };
}

/**
 * Ключ периента для идемпотентности (критерий приёмки 7.3 №5):
 * DAILY → "2026-10-07", WEEKLY → "2026-W41", MONTHLY → "2026-10".
 */
export function periodKey(frequency: string, date: Date | string): string {
  const d = toDate(date);
  switch (frequency) {
    case "WEEKLY": {
      const { year, week } = isoWeek(d);
      return `${year}-W${String(week).padStart(2, "0")}`;
    }
    case "MONTHLY":
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    case "DAILY":
    default:
      return toKeyPart(d);
  }
}

function parseWeekdays(raw: string): number[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is number => typeof v === "number" && v >= 0 && v <= 6);
  } catch {
    return [];
  }
}

const DAY_MS = 86_400_000;

/**
 * Следующая дата создания строго после `after`.
 *
 * - DAILY: через `interval` дней.
 * - MONTHLY: через `interval` месяцев с сохранением дня (31 → 28/29/30 в коротких месяцах).
 * - WEEKLY: первый подходящий день из `weekdays` (или тот же день недели, если не заданы),
 *   недели считаются кратными `interval` от недели `after`.
 */
export function nextOccurrence(rule: RecurringRuleLike, after: Date | string): Date {
  const from = startOfDay(toDate(after));
  const interval = Math.max(1, Math.floor(rule.interval || 1));

  if (rule.frequency === "MONTHLY") {
    const result = new Date(from);
    const dayOfMonth = result.getDate();
    result.setMonth(result.getMonth() + interval);
    // Январь 31 + 1 месяц → 28 февраля: setMonth переполняется, нормализуем.
    if (result.getDate() !== dayOfMonth) result.setDate(0);
    return result;
  }

  if (rule.frequency === "WEEKLY") {
    const weekdays = parseWeekdays(rule.weekdays);
    const allowed = weekdays.length > 0 ? new Set(weekdays) : new Set([from.getDay()]);
    const fromWeekStart = new Date(from);
    fromWeekStart.setDate(fromWeekStart.getDate() - ((fromWeekStart.getDay() + 6) % 7));

    for (let day = 1; day <= 7 * interval * 53; day++) {
      const candidate = new Date(from.getTime() + day * DAY_MS);
      if (!allowed.has(candidate.getDay())) continue;
      const weekStart = new Date(candidate);
      weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
      const weekDiff = Math.round((weekStart.getTime() - fromWeekStart.getTime()) / (7 * DAY_MS));
      if (weekDiff % interval === 0) return candidate;
    }
    return new Date(from.getTime() + 7 * interval * DAY_MS);
  }

  // DAILY и любые неизвестные значения — как DAILY.
  return new Date(from.getTime() + interval * DAY_MS);
}

/**
 * Решение о создании экземпляра (идемпотентно: за период — не более одного).
 * Возвращает, нужно ли создавать, ключ периента и дату создания.
 */
export function instancePlan(
  rule: RecurringRuleLike,
  now: Date | string = new Date(),
): { create: boolean; period: string; occurrence: Date } {
  const nowDate = startOfDay(toDate(now));
  const nextAt = startOfDay(toDate(rule.nextAt));
  const period = periodKey(rule.frequency, nextAt);

  if (nextAt > nowDate) return { create: false, period, occurrence: nextAt };
  if (rule.lastPeriod === period) return { create: false, period, occurrence: nextAt };

  return { create: true, period, occurrence: nextAt };
}

/** Следующее `nextAt` после создания экземпляра. */
export function advanceRule(rule: RecurringRuleLike, occurrence: Date): Date {
  return nextOccurrence(rule, occurrence);
}
