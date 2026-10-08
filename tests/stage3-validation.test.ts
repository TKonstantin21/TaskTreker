import { describe, expect, it } from "vitest";

import {
  closeSprintSchema,
  createSprintSchema,
  recurringRuleSchema,
  reportQuerySchema,
  templateSchema,
  timeEntrySchema,
  updateRecurringRuleSchema,
  type RecurringRuleInput,
  type UpdateRecurringRuleInput,
} from "@/lib/validation";

describe("createSprintSchema (SPEC 7.3.1)", () => {
  const valid = {
    projectId: "proj-1",
    name: "Спринт 1",
    startsAt: "2026-10-01",
    endsAt: "2026-10-14",
  };

  it("принимает валидный спринт, trимит имя и чистит пустую goal", () => {
    const parsed = createSprintSchema.parse({ ...valid, name: "  Спринт 1  ", goal: "" });
    expect(parsed.name).toBe("Спринт 1");
    expect(parsed.goal).toBeNull();
    expect(parsed.startsAt).toBe("2026-10-01");
    expect(parsed.endsAt).toBe("2026-10-14");
  });

  it("пустое имя → ошибка", () => {
    expect(createSprintSchema.safeParse({ ...valid, name: "" }).success).toBe(false);
    expect(createSprintSchema.safeParse({ ...valid, name: "   " }).success).toBe(false);
    expect(createSprintSchema.safeParse({ ...valid, name: "x".repeat(101) }).success).toBe(false);
  });

  it("endsAt <= startsAt → ошибка с path endsAt", () => {
    const equal = createSprintSchema.safeParse({
      ...valid,
      startsAt: "2026-10-14",
      endsAt: "2026-10-14",
    });
    expect(equal.success).toBe(false);
    expect(equal.error?.issues.some((issue) => issue.path.join(".") === "endsAt")).toBe(true);

    const reversed = createSprintSchema.safeParse({
      ...valid,
      startsAt: "2026-10-14",
      endsAt: "2026-10-01",
    });
    expect(reversed.success).toBe(false);
    expect(reversed.error?.issues.some((issue) => issue.path.join(".") === "endsAt")).toBe(true);
  });

  it("даты принимаются и Date-объектом, превращаются в ISO-строки", () => {
    const parsed = createSprintSchema.parse({
      ...valid,
      startsAt: new Date("2026-10-01T09:00:00.000Z"),
      endsAt: new Date("2026-10-14T09:00:00.000Z"),
    });
    expect(parsed.startsAt).toBe("2026-10-01T09:00:00.000Z");
    expect(parsed.endsAt).toBe("2026-10-14T09:00:00.000Z");
  });

  it("проект обязателен", () => {
    const withoutProject: Partial<typeof valid> = { ...valid };
    delete withoutProject.projectId;
    expect(createSprintSchema.safeParse(withoutProject).success).toBe(false);
  });
});

describe("closeSprintSchema (SPEC 7.3.1)", () => {
  it("валидное решение возвращается как есть", () => {
    for (const decision of ["NEXT_SPRINT", "BACKLOG", "KEEP"] as const) {
      expect(closeSprintSchema.parse({ decision })).toEqual({ decision });
    }
  });

  it("null и undefined → null (нет решения)", () => {
    expect(closeSprintSchema.parse({ decision: null })).toEqual({ decision: null });
    expect(closeSprintSchema.parse({})).toEqual({ decision: null });
  });

  it("мусорное решение → ошибка", () => {
    expect(closeSprintSchema.safeParse({ decision: "MAYBE" }).success).toBe(false);
    expect(closeSprintSchema.safeParse({ decision: "delete" }).success).toBe(false);
  });
});

describe("timeEntrySchema (SPEC 7.3.2)", () => {
  const valid = { issueKey: "WEB-1", minutes: 25 };

  it("minutes 0 и 1441 → ошибка; 1..1440 → ок", () => {
    expect(timeEntrySchema.safeParse({ ...valid, minutes: 0 }).success).toBe(false);
    expect(timeEntrySchema.safeParse({ ...valid, minutes: 1441 }).success).toBe(false);
    expect(timeEntrySchema.safeParse({ ...valid, minutes: 1.5 }).success).toBe(false);
    expect(timeEntrySchema.safeParse({ ...valid, minutes: 1 }).success).toBe(true);
    expect(timeEntrySchema.safeParse({ ...valid, minutes: 1440 }).success).toBe(true);
  });

  it("note длиннее 500 символов → ошибка, край 500 → ок", () => {
    expect(timeEntrySchema.safeParse({ ...valid, note: "a".repeat(501) }).success).toBe(false);
    expect(timeEntrySchema.safeParse({ ...valid, note: "a".repeat(500) }).success).toBe(true);
  });

  it("пустая note → null, без даты → поле отсутствует", () => {
    const parsed = timeEntrySchema.parse({ ...valid, note: "" });
    expect(parsed.note).toBeNull();
    expect(parsed.date).toBeUndefined();
    expect(parsed.issueKey).toBe("WEB-1");
  });

  it("дата по умолчанию: Date-объект превращается в ISO-строку", () => {
    const parsed = timeEntrySchema.parse({
      ...valid,
      date: new Date("2026-10-07T12:00:00.000Z"),
    });
    expect(parsed.date).toBe("2026-10-07T12:00:00.000Z");
  });
});

describe("templateSchema (SPEC 7.3.4)", () => {
  it("принимает валидный шаблон и чистит пустой body", () => {
    const parsed = templateSchema.parse({
      title: "Баг с приложенным логом",
      body: "",
      type: "BUG",
      labels: ["backend", "ui"],
    });
    expect(parsed.title).toBe("Баг с приложенным логом");
    expect(parsed.body).toBeNull();
    expect(parsed.type).toBe("BUG");
    expect(parsed.labels).toEqual(["backend", "ui"]);
  });

  it("пустой title → ошибка", () => {
    expect(templateSchema.safeParse({ title: "" }).success).toBe(false);
  });

  it("неизвестный type и слишком много меток → ошибка", () => {
    expect(templateSchema.safeParse({ title: "X", type: "EPIC" }).success).toBe(false);
    expect(
      templateSchema.safeParse({ title: "X", labels: Array.from({ length: 21 }, (_, i) => `l${i}`) })
        .success,
    ).toBe(false);
  });
});

describe("recurringRuleSchema (SPEC 7.3.5)", () => {
  const valid = {
    projectId: "proj-1",
    title: "Ежедневная проверка",
    frequency: "DAILY",
    nextAt: "2026-10-07",
  } as const;

  it("DAILY-правило без interval → interval=1 по умолчанию", () => {
    const parsed: RecurringRuleInput = recurringRuleSchema.parse(valid);
    expect(parsed.interval).toBe(1);
    expect(parsed.frequency).toBe("DAILY");
    expect(parsed.nextAt).toBe("2026-10-07");
  });

  it("WEEKLY без weekdays → ошибка с path weekdays (критерий 7.3 №5)", () => {
    const result = recurringRuleSchema.safeParse({ ...valid, frequency: "WEEKLY" });
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((issue) => issue.path.join(".") === "weekdays")).toBe(true);
  });

  it("WEEKLY с weekdays → ок", () => {
    const parsed = recurringRuleSchema.parse({
      ...valid,
      frequency: "WEEKLY",
      weekdays: [1, 5],
    });
    expect(parsed.weekdays).toEqual([1, 5]);
  });

  it("interval < 1 и дробный interval → ошибка", () => {
    expect(recurringRuleSchema.safeParse({ ...valid, interval: 0 }).success).toBe(false);
    expect(recurringRuleSchema.safeParse({ ...valid, interval: -3 }).success).toBe(false);
    expect(recurringRuleSchema.safeParse({ ...valid, interval: 1.5 }).success).toBe(false);
    expect(recurringRuleSchema.safeParse({ ...valid, interval: 2 }).success).toBe(true);
  });

  it("weekdays вне диапазона 0..6 → ошибка", () => {
    expect(recurringRuleSchema.safeParse({ ...valid, frequency: "WEEKLY", weekdays: [7] }).success).toBe(false);
    expect(recurringRuleSchema.safeParse({ ...valid, frequency: "WEEKLY", weekdays: [-1] }).success).toBe(false);
  });
});

describe("updateRecurringRuleSchema (SPEC 7.3.5)", () => {
  it("partial: пустой объект валиден", () => {
    const parsed: UpdateRecurringRuleInput = updateRecurringRuleSchema.parse({});
    expect(parsed).toEqual({});
  });

  it("projectId отсутствует в типе обновления", () => {
    expect(
      Object.prototype.hasOwnProperty.call(updateRecurringRuleSchema.shape, "projectId"),
    ).toBe(false);
    const parsed = updateRecurringRuleSchema.parse({ projectId: "proj-1", title: "X" });
    // zod отбрасывает неизвестные ключи — projectId в результат не попадает.
    expect(parsed).toEqual({ title: "X" });
  });

  it("обновление отдельных полей с сохранением валидации", () => {
    expect(updateRecurringRuleSchema.parse({ title: "Новый заголовок" }).title).toBe("Новый заголовок");
    expect(updateRecurringRuleSchema.safeParse({ interval: 0 }).success).toBe(false);
    expect(
      updateRecurringRuleSchema.safeParse({ frequency: "WEEKLY", weekdays: [2] }).success,
    ).toBe(true);
  });
});

describe("reportQuerySchema (SPEC 7.3.3)", () => {
  it("stuckDays по умолчанию — 3", () => {
    expect(reportQuerySchema.parse({})).toEqual({ stuckDays: 3 });
    expect(reportQuerySchema.parse({ from: "2026-10-01", to: "2026-10-05" }).stuckDays).toBe(3);
  });

  it("stuckDays коерсится из строки \"5\" → 5", () => {
    expect(reportQuerySchema.parse({ stuckDays: "5" }).stuckDays).toBe(5);
    expect(reportQuerySchema.parse({ stuckDays: 5 }).stuckDays).toBe(5);
  });

  it("мусор и нулевые значения → ошибка", () => {
    expect(reportQuerySchema.safeParse({ stuckDays: "abc" }).success).toBe(false);
    expect(reportQuerySchema.safeParse({ stuckDays: 0 }).success).toBe(false);
    expect(reportQuerySchema.safeParse({ stuckDays: "0" }).success).toBe(false);
    expect(reportQuerySchema.safeParse({ stuckDays: 366 }).success).toBe(false);
  });
});