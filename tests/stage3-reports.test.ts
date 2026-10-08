import { describe, expect, it } from "vitest";

import {
  REPORT_STUCK_DAYS_DEFAULT,
  buildReportMarkdown,
  emptyReport,
  fillDailyBuckets,
  shares,
  type ReportSummary,
} from "@/lib/reports";

describe("REPORT_STUCK_DAYS_DEFAULT", () => {
  it("порог «застрявших» по умолчанию — 3 дня (SPEC 7.3.3)", () => {
    expect(REPORT_STUCK_DAYS_DEFAULT).toBe(3);
    expect(emptyReport("2026-10-01", "2026-10-05").stuckDays).toBe(3);
  });
});

describe("fillDailyBuckets (SPEC 7.3.3)", () => {
  it("пустой/обратный диапазон → пусто", () => {
    expect(fillDailyBuckets("2026-10-05", "2026-10-04", [])).toEqual([]);
    expect(fillDailyBuckets("2026-10-01", "2026-09-30", [])).toEqual([]);
    expect(fillDailyBuckets("не дата", "2026-10-01", [])).toEqual([]);
    expect(fillDailyBuckets("2026-10-01", "не дата", [])).toEqual([]);
  });

  it("дыры заполняются нулями, включая границы from/to", () => {
    const buckets = fillDailyBuckets("2026-10-01", "2026-10-05", [
      { day: "2026-10-03", count: 2 },
    ]);
    expect(buckets).toEqual([
      { day: "2026-10-01", count: 0 },
      { day: "2026-10-02", count: 0 },
      { day: "2026-10-03", count: 2 },
      { day: "2026-10-04", count: 0 },
      { day: "2026-10-05", count: 0 },
    ]);
  });

  it("полностью пустой ряд → нули на всём диапазоне", () => {
    const buckets = fillDailyBuckets("2026-10-01", "2026-10-02", []);
    expect(buckets).toEqual([
      { day: "2026-10-01", count: 0 },
      { day: "2026-10-02", count: 0 },
    ]);
  });

  it("точки вне диапазона игнорируются", () => {
    const buckets = fillDailyBuckets("2026-10-01", "2026-10-03", [
      { day: "2026-09-30", count: 9 },
      { day: "2026-10-02", count: 4 },
      { day: "2026-10-06", count: 7 },
    ]);
    expect(buckets).toEqual([
      { day: "2026-10-01", count: 0 },
      { day: "2026-10-02", count: 4 },
      { day: "2026-10-03", count: 0 },
    ]);
  });

  it("формат дня — ISO YYYY-MM-DD с ведущими нулями", () => {
    const buckets = fillDailyBuckets("2026-01-01", "2026-01-05", [{ day: "2026-01-03", count: 1 }]);
    for (const bucket of buckets) {
      expect(bucket.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(buckets[0]?.day).toBe("2026-01-01");
    expect(buckets.at(-1)?.day).toBe("2026-01-05");
  });

  it("диапазон в один день → одна точка", () => {
    expect(fillDailyBuckets("2026-10-07", "2026-10-07", [])).toEqual([
      { day: "2026-10-07", count: 0 },
    ]);
  });
});

describe("shares (SPEC 7.3.3)", () => {
  it("пустой вход → []", () => {
    expect(shares([])).toEqual([]);
  });

  it("доли в процентах от суммы count, округление до десятых", () => {
    expect(shares([{ count: 1 }, { count: 1 }, { count: 2 }])).toEqual([25, 25, 50]);
    expect(shares([{ count: 1 }, { count: 1 }, { count: 1 }])).toEqual([33.3, 33.3, 33.3]);
    expect(shares([{ count: 3 }, { count: 1 }])).toEqual([75, 25]);
  });

  it("сумма count ненулевая — доли складываются в ~100%", () => {
    const rows = [{ count: 7 }, { count: 3 }, { count: 2 }, { count: 1 }];
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    expect(total).toBe(13);
    const result = shares(rows);
    expect(result.reduce((sum, value) => sum + value, 0)).toBeGreaterThanOrEqual(99.9);
    expect(result.reduce((sum, value) => sum + value, 0)).toBeLessThanOrEqual(100.1);
  });

  it("сохраняет порядок входа — строки отчёта уже отсортированы по убыванию", () => {
    const rows = [{ count: 10 }, { count: 5 }, { count: 1 }];
    const result = shares(rows);
    expect(result).toEqual([...result].sort((a, b) => b - a));
    expect(result[0]).toBeGreaterThan(result[1]!);
    expect(result[1]).toBeGreaterThan(result[2]!);
  });

  it("все нули → нулевые доли без деления на ноль", () => {
    expect(shares([{ count: 0 }, { count: 0 }])).toEqual([0, 0]);
  });
});

describe("buildReportMarkdown (критерий 7.3 №4 — все пять блоков)", () => {
  const markers = [
    "## Завершённые задачи по дням",
    "## Распределение задач",
    "## Время и оценки",
    "## Самые затяжные задачи",
    "## Застрявшие задачи (в статусе дольше 3 дн.)",
  ];

  function filledReport(): ReportSummary {
    return {
      ...emptyReport("2026-10-01", "2026-10-05", "WEB"),
      completedByDay: [
        { day: "2026-10-02", count: 3 },
        { day: "2026-10-04", count: 1 },
      ],
      byStatus: [
        { key: "DONE", title: "Готово", count: 3 },
        { key: "TODO", title: "К работе", count: 1 },
      ],
      byType: [
        { key: "BUG", title: "Баг", count: 2 },
        { key: "FEATURE", title: "Фича", count: 2 },
      ],
      byLabel: [{ key: "urgent", title: "urgent", count: 4 }],
      totalSpentMin: 125,
      totalEstimateMin: 60,
      deviationMin: 65,
      topSpent: [
        {
          key: "WEB-1",
          title: "Затяжная задача",
          spentMin: 95,
          estimateMin: 60,
          completedAt: "2026-10-03T14:05:00.000Z",
        },
        {
          key: "WEB-2",
          title: "Без оценки",
          spentMin: 30,
          estimateMin: null,
          completedAt: null,
        },
      ],
      stuck: [{ key: "WEB-3", title: "Зависла", status: "IN_PROGRESS", days: 5 }],
      stuckDays: 3,
    };
  }

  it("содержит заголовки всех пяти блоков отчёта в порядке SPEC 7.3.3", () => {
    const md = buildReportMarkdown(filledReport());
    let previous = -1;
    for (const marker of markers) {
      const index = md.indexOf(marker);
      expect(index, `нет блока «${marker}»`).toBeGreaterThan(-1);
      expect(index).toBeGreaterThan(previous);
      previous = index;
    }
  });

  it("содержит подблоки долей: по статусам, типам и меткам", () => {
    const md = buildReportMarkdown(filledReport());
    expect(md).toContain("### По статусам");
    expect(md).toContain("### По типам");
    expect(md).toContain("### По меткам");
    expect(md).toContain("50%");
    expect(md).toContain("25%");
  });

  it("таблица топ-10: задача → факт → оценка → дата закрытия", () => {
    const md = buildReportMarkdown(filledReport());
    expect(md).toContain("| Задача | Название | Факт | Оценка | Дата закрытия |");
    expect(md).toContain("| WEB-1 | Затяжная задача | 1 ч 35 мин | 1 ч | 2026-10-03 |");
    expect(md).toContain("| WEB-2 | Без оценки | 30 мин | — | — |");
  });

  it("суммарное время и отклонение со знаком", () => {
    const md = buildReportMarkdown(filledReport());
    expect(md).toContain("Затрачено всего: **2 ч 5 мин**");
    expect(md).toContain("Оценка (сумма по задачам с оценкой): **1 ч**");
    expect(md).toContain("Отклонение (факт − оценка): **+1 ч 5 мин**");

    // Отрицательное отклонение: знак один раз, без дублирования ("-50 мин").
    const under = buildReportMarkdown({
      ...emptyReport("2026-10-01", "2026-10-05"),
      totalSpentMin: 10,
      totalEstimateMin: 60,
      deviationMin: -50,
    });
    expect(under).toContain("Отклонение (факт − оценка): **-50 мин**");

    const underHours = buildReportMarkdown({
      ...emptyReport("2026-10-01", "2026-10-05"),
      totalSpentMin: 10,
      totalEstimateMin: 110,
      deviationMin: -100,
    });
    expect(underHours).toContain("Отклонение (факт − оценка): **-1 ч 40 мин**");
  });

  it("блок завершённых по дням — таблица с ISO-датами", () => {
    const md = buildReportMarkdown(filledReport());
    expect(md).toContain("| Дата | Завершено |");
    expect(md).toContain("| 2026-10-02 | 3 |");
    expect(md).toContain("| 2026-10-04 | 1 |");
  });

  it("блок застрявших показывает название статуса и дни", () => {
    const md = buildReportMarkdown(filledReport());
    expect(md).toContain("## Застрявшие задачи (в статусе дольше 3 дн.)");
    expect(md).toContain("| WEB-3 | Зависла | В работе | 5 |");
  });

  it("шапка отчёта содержит период и ключ проекта", () => {
    const md = buildReportMarkdown(filledReport());
    expect(md.startsWith("# Отчёт 2026-10-01 — 2026-10-05 · WEB")).toBe(true);
    expect(buildReportMarkdown(emptyReport("2026-10-01", "2026-10-05"))).toContain(
      "# Отчёт 2026-10-01 — 2026-10-05",
    );
  });

  it("пустой отчёт не падает и содержит все пять блоков с заглушками", () => {
    const md = buildReportMarkdown(emptyReport("2026-10-01", "2026-10-05"));
    for (const marker of markers) {
      expect(md).toContain(marker);
    }
    expect(md).toContain("_За период нет завершённых задач._");
    expect(md).toContain("_Нет данных._");
    expect(md).toContain("_Нет записей времени._");
    expect(md).toContain("_Застрявших задач нет._");
  });

  it("спецсимволы в названиях экранируются в таблицах", () => {
    const md = buildReportMarkdown({
      ...emptyReport("2026-10-01", "2026-10-05"),
      topSpent: [
        { key: "WEB-9", title: "a | b", spentMin: 5, estimateMin: null, completedAt: null },
      ],
      stuck: [{ key: "WEB-9", title: "a | b", status: "UNKNOWN_STATUS", days: 4 }],
    });
    expect(md).toContain("a \\| b");
  });
});
