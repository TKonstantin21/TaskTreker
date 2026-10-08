import { describe, expect, it } from "vitest";

import {
  advanceRule,
  instancePlan,
  isoWeek,
  periodKey,
  type RecurringRuleLike,
} from "@/lib/recurring";

/** Правило со значениями по умолчанию — тесты переопределяют только нужное. */
function makeRule(partial: Partial<RecurringRuleLike> = {}): RecurringRuleLike {
  return {
    frequency: "DAILY",
    interval: 1,
    weekdays: "[]",
    nextAt: "2026-10-07T09:00:00",
    lastPeriod: null,
    ...partial,
  };
}

/** Локальный ключ дня YYYY-MM-DD из результата nextOccurrence/advanceRule. */
function dayKey(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

describe("periodKey (идемпотентность, критерий 7.3 №5)", () => {
  it("DAILY → YYYY-MM-DD, включая границы года", () => {
    expect(periodKey("DAILY", "2026-10-07T12:34:00")).toBe("2026-10-07");
    expect(periodKey("DAILY", "2026-12-31")).toBe("2026-12-31");
    expect(periodKey("DAILY", "2027-01-01")).toBe("2027-01-01");
    expect(periodKey("DAILY", new Date(2026, 0, 1))).toBe("2026-01-01");
  });

  it("MONTHLY → YYYY-MM, включая границы года", () => {
    expect(periodKey("MONTHLY", "2026-10-07")).toBe("2026-10");
    expect(periodKey("MONTHLY", "2026-12-31")).toBe("2026-12");
    expect(periodKey("MONTHLY", "2027-01-01")).toBe("2027-01");
  });

  it("WEEKLY → ISO-неделя YYYY-Www", () => {
    expect(periodKey("WEEKLY", "2026-10-07")).toBe("2026-W41"); // среда
    expect(periodKey("WEEKLY", "2026-10-05")).toBe("2026-W41"); // понедельник — старт недели
    expect(periodKey("WEEKLY", "2026-10-11")).toBe("2026-W41"); // воскресенье — конец недели
    expect(periodKey("WEEKLY", "2026-10-04")).toBe("2026-W40"); // воскресенье прошлой недели
  });

  it("WEEKLY на границе года использует ISO-год, а не календарный", () => {
    expect(periodKey("WEEKLY", "2025-12-31")).toBe("2026-W01"); // ср, неделя 2026-го
    expect(periodKey("WEEKLY", "2026-01-01")).toBe("2026-W01"); // чт
    expect(periodKey("WEEKLY", "2025-12-29")).toBe("2026-W01"); // пн, уже неделя 2026-го
    expect(periodKey("WEEKLY", "2026-12-31")).toBe("2026-W53"); // високосная неделя 53
  });

  it("неизвестная частота ведёт себя как DAILY", () => {
    expect(periodKey("HOURLY", "2026-10-07")).toBe("2026-10-07");
  });
});

describe("isoWeek", () => {
  it("возвращает ISO-год и номер недели", () => {
    expect(isoWeek(new Date(2026, 9, 7))).toEqual({ year: 2026, week: 41 });
    expect(isoWeek(new Date(2025, 11, 31))).toEqual({ year: 2026, week: 1 });
    expect(isoWeek(new Date(2026, 11, 31))).toEqual({ year: 2026, week: 53 });
  });
});

describe("instancePlan", () => {
  it("lastPeriod=null → create=true и период берётся из nextAt", () => {
    const plan = instancePlan(makeRule({ nextAt: "2026-10-07T09:00:00", lastPeriod: null }), "2026-10-07T12:00:00");
    expect(plan.create).toBe(true);
    expect(plan.period).toBe("2026-10-07");
    expect(dayKey(plan.occurrence)).toBe("2026-10-07");
  });

  it("идемпотентность: два instancePlan с одинаковым now после создания → create=false", () => {
    const now = "2026-10-07T12:00:00";
    const first = instancePlan(makeRule({ nextAt: "2026-10-07T09:00:00", lastPeriod: null }), now);
    expect(first.create).toBe(true);

    // Между вызовами «созданный» экземпляр сохранил ключ периода в lastPeriod.
    const saved = makeRule({ nextAt: "2026-10-07T09:00:00", lastPeriod: first.period });
    const second = instancePlan(saved, now);
    expect(second.create).toBe(false);
    expect(second.period).toBe(first.period);
  });

  it("nextAt в будущем → create=false независимо от lastPeriod", () => {
    const plan = instancePlan(makeRule({ nextAt: "2026-10-08T09:00:00", lastPeriod: null }), "2026-10-07T12:00:00");
    expect(plan.create).toBe(false);
    expect(plan.period).toBe("2026-10-08");
  });

  it("сдвиг nextAt внутрь следующего периода → create=true и новый period", () => {
    const now1 = "2026-10-07T12:00:00";
    const first = instancePlan(makeRule({ nextAt: "2026-10-07T09:00:00", lastPeriod: null }), now1);
    expect(first.create).toBe(true);

    const advanced = makeRule({ nextAt: "2026-10-08T09:00:00", lastPeriod: first.period });
    const second = instancePlan(advanced, "2026-10-08T12:00:00");
    expect(second.create).toBe(true);
    expect(second.period).toBe("2026-10-08");
    expect(second.period).not.toBe(first.period);
  });

  it("WEEKLY: период — ISO-неделя, идемпотентно внутри недели", () => {
    const now = "2026-10-07T12:00:00"; // среда недели 41
    const rule = makeRule({ frequency: "WEEKLY", weekdays: "[1,3]", nextAt: "2026-10-05T09:00:00", lastPeriod: null });
    const first = instancePlan(rule, now);
    expect(first.create).toBe(true);
    expect(first.period).toBe("2026-W41");

    const again = instancePlan({ ...rule, lastPeriod: first.period }, now);
    expect(again.create).toBe(false);

    // Следующая неделя (nextAt сдвинут на 7 дней) → новый период.
    const nextWeek = instancePlan({ ...rule, nextAt: "2026-10-12T09:00:00", lastPeriod: first.period }, "2026-10-12T12:00:00");
    expect(nextWeek.create).toBe(true);
    expect(nextWeek.period).toBe("2026-W42");
  });

  it("MONTHLY c 31-м числом: период меняется после перехода в короткий февраль", () => {
    const rule = makeRule({ frequency: "MONTHLY", nextAt: "2026-01-31T09:00:00", lastPeriod: "2026-01" });
    const inJanuary = instancePlan(rule, "2026-01-31T12:00:00");
    expect(inJanuary.create).toBe(false);
    expect(inJanuary.period).toBe("2026-01");

    // advanceRule клампит 31 января → 28 февраля (2026 невисокосный).
    const occurrence = new Date(2026, 0, 31);
    const nextAt = advanceRule(rule, occurrence);
    expect(dayKey(nextAt)).toBe("2026-02-28");

    const inFebruary = instancePlan({ ...rule, nextAt }, "2026-02-28T12:00:00");
    expect(inFebruary.create).toBe(true);
    expect(inFebruary.period).toBe("2026-02");
  });
});

describe("advanceRule / nextOccurrence", () => {
  it("DAILY со сдвигом на interval дней", () => {
    const next = advanceRule(makeRule({ interval: 3 }), new Date(2026, 9, 7));
    expect(dayKey(next)).toBe("2026-10-10");
  });

  it("DAILY пересекает границу месяца и года", () => {
    expect(dayKey(advanceRule(makeRule({ interval: 1 }), new Date(2026, 11, 31)))).toBe("2027-01-01");
    expect(dayKey(advanceRule(makeRule({ interval: 5 }), new Date(2026, 1, 24)))).toBe("2026-03-01");
  });

  it("WEEKLY учитывает выбранные дни недели (weekdays)", () => {
    // пятница [5] после понедельника
    expect(
      dayKey(advanceRule(makeRule({ frequency: "WEEKLY", weekdays: "[5]" }), new Date(2026, 9, 5))),
    ).toBe("2026-10-09");
    // понедельник+среда [1,3] после среды → ближайший понедельник
    expect(
      dayKey(advanceRule(makeRule({ frequency: "WEEKLY", weekdays: "[1,3]" }), new Date(2026, 9, 7))),
    ).toBe("2026-10-12");
  });

  it("WEEKLY без дней (пустой массив) сохраняет день недели occurrence", () => {
    expect(
      dayKey(advanceRule(makeRule({ frequency: "WEEKLY", weekdays: "[]" }), new Date(2026, 9, 7))),
    ).toBe("2026-10-14");
  });

  it("битый JSON в weekdays → ведёт себя как отсутствие дней недели", () => {
    expect(
      dayKey(advanceRule(makeRule({ frequency: "WEEKLY", weekdays: "не json" }), new Date(2026, 9, 7))),
    ).toBe("2026-10-14");
    expect(
      dayKey(advanceRule(makeRule({ frequency: "WEEKLY", weekdays: '"строка"' }), new Date(2026, 9, 5))),
    ).toBe("2026-10-12");
  });

  it("WEEKLY с interval=2 считает недели кратно интервалу", () => {
    expect(
      dayKey(advanceRule(makeRule({ frequency: "WEEKLY", interval: 2, weekdays: "[1]" }), new Date(2026, 9, 5))),
    ).toBe("2026-10-19");
  });

  it("MONTHLY: 31-е число клампится в коротком месяце, високосный год учитывается", () => {
    expect(dayKey(advanceRule(makeRule({ frequency: "MONTHLY" }), new Date(2026, 0, 31)))).toBe("2026-02-28");
    expect(dayKey(advanceRule(makeRule({ frequency: "MONTHLY" }), new Date(2024, 0, 31)))).toBe("2024-02-29");
    expect(dayKey(advanceRule(makeRule({ frequency: "MONTHLY" }), new Date(2026, 0, 30)))).toBe("2026-02-28");
    expect(dayKey(advanceRule(makeRule({ frequency: "MONTHLY" }), new Date(2026, 0, 29)))).toBe("2026-02-28");
  });

  it("MONTHLY: переход через границу года и интервал > 1", () => {
    expect(dayKey(advanceRule(makeRule({ frequency: "MONTHLY" }), new Date(2025, 11, 31)))).toBe("2026-01-31");
    expect(dayKey(advanceRule(makeRule({ frequency: "MONTHLY", interval: 3 }), new Date(2026, 0, 31)))).toBe("2026-04-30");
    expect(dayKey(advanceRule(makeRule({ frequency: "MONTHLY" }), new Date(2026, 9, 15)))).toBe("2026-11-15");
  });

  it("interval=0 и дробный interval приводятся к минимуму 1", () => {
    expect(dayKey(advanceRule(makeRule({ interval: 0 }), new Date(2026, 9, 7)))).toBe("2026-10-08");
    expect(dayKey(advanceRule(makeRule({ interval: 2.9 }), new Date(2026, 9, 7)))).toBe("2026-10-09");
  });

  it("nextAt строкой или Date обрабатываются одинаково", () => {
    const rule = makeRule({ nextAt: "2026-10-07T09:00:00" });
    const asDate = makeRule({ nextAt: new Date(2026, 9, 7, 9) });
    const now = "2026-10-07T12:00:00";
    expect(instancePlan(rule, now).period).toBe(instancePlan(asDate, now).period);
    expect(dayKey(advanceRule(rule, new Date(2026, 9, 7, 9)))).toBe("2026-10-08");
  });
});
