import { describe, expect, it } from "vitest";
import { parseQuickAdd, describeTokens, templateToQuickAddLine } from "@/lib/quick-add";
import { normalizeLabelName, normalizeProjectKey, isValidProjectKey } from "@/lib/labels";
import { buildPrompt } from "@/lib/prompt";
import type { PromptIssue, PromptProject } from "@/lib/prompt";

describe("quick-add parser (SPEC 6.5)", () => {
  it("отделяет многострочное описание маркером --", () => {
    const result = parseQuickAdd("Сверстать лендинг -- Секции: hero и тарифы");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.title).toBe("Сверстать лендинг");
    expect(result.value.description).toBe("Секции: hero и тарифы");
  });

  it("распознаёт проект, тип, приоритет, дедлайн, оценку и метки", () => {
    const result = parseQuickAdd("Починить 500 @Acme !HIGH BUG ?120 @2026-04-01 #urgent #frontend");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.title).toBe("Починить 500");
    expect(result.value.projectQuery).toBe("Acme");
    expect(result.value.type).toBe("BUG");
    expect(result.value.priority).toBe("HIGH");
    expect(result.value.labels).toEqual(["urgent", "frontend"]);
    expect(result.value.estimateMin).toBe(120);
    expect(result.value.dueDate).toBe("2026-04-01");
  });

  it("понимает токен #! для бэклога", () => {
    const result = parseQuickAdd("#! Подумать над архитектурой");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.forceBacklog).toBe(true);
    expect(result.value.title).toBe("Подумать над архитектурой");
  });

  it("оставляет неизвестные токены в названии", () => {
    const result = parseQuickAdd("!bug !!urgent Починить");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.title).toBe("!bug !!urgent Починить");
    expect(result.value.priority).toBe("MEDIUM");
  });

  it("дедуплицирует метки", () => {
    const result = parseQuickAdd("Тест #Frontend #frontend #FE");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.labels).toEqual(["frontend", "fe"]);
  });

  it("разбирает относительные даты", () => {
    const now = new Date(2026, 0, 15, 12, 0, 0);
    expect(parseQuickAdd("@+7 Тест", now).ok).toBe(true);
    const plusSeven = parseQuickAdd("@+7 Тест", now);
    if (!plusSeven.ok) return;
    expect(plusSeven.value.dueDate).toBe("2026-01-22");
  });

  it("отказывается принимать пустой ввод", () => {
    expect(parseQuickAdd("   ").ok).toBe(false);
  });

  it("описывает токены человеческим языком", () => {
    const result = parseQuickAdd("#urgent !HIGH BUG ?60 Починить");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const described = describeTokens(result.value);
    expect(described).toContain("Метки: urgent");
    expect(described).toContain("Приоритет: HIGH");
    expect(described).toContain("Тип: BUG");
    expect(described).toContain("Оценка: 60 мин");
  });
});

describe("labels and project keys (SPEC 6.2)", () => {
  it("нормализует имя метки в нижний регистр без пробелов", () => {
    expect(normalizeLabelName("  Front End ")).toBe("front-end");
  });

  it("возвращает null для пустой метки", () => {
    expect(normalizeLabelName("   ")).toBeNull();
  });

  it("uppercase-ит ключ проекта", () => {
    expect(normalizeProjectKey(" acm ")).toBe("ACM");
  });

  it("транслитерирует кириллицу в ключе", () => {
    expect(normalizeProjectKey("Тест")).toBe("TEST");
    expect(normalizeProjectKey("Мой проект")).toBe("MOYPROEKT");
    expect(normalizeProjectKey("Щука-2")).toBe("SCHUKA2");
    expect(normalizeProjectKey("Объект")).toBe("OBEKT");
  });

  it("отклоняет ключ с недопустимыми символами", () => {
    expect(isValidProjectKey("A")).toBe(false);
    expect(isValidProjectKey("TOOLONGKEY")).toBe(false);
    expect(isValidProjectKey("AC-1")).toBe(false);
    expect(isValidProjectKey("ACM2")).toBe(true);
  });
});

describe("prompt builder (SPEC 7.1.9)", () => {
  const project: PromptProject = {
    key: "ACM",
    name: "Acme SaaS",
    repoUrl: "https://github.com/example/acme-saas",
    stackNotes: "Next.js, Prisma, SQLite",
  };

  const issue: PromptIssue = {
    key: "ACM-12",
    title: "Сверстать лендинг",
    description: "Секции: hero, тарифы",
    type: "FEATURE",
    priority: "HIGH",
    status: "IN_PROGRESS",
    estimateMin: 240,
    dueDate: "2026-01-01T00:00:00.000Z",
    checklist: [{ text: "Секция hero", done: true }, { text: "Мобильная адаптация", done: false }],
  };

  it("включает ключ, контекст проекта, критерии и чеклист", () => {
    const prompt = buildPrompt(issue, project);
    expect(prompt).toContain("ACM-12");
    expect(prompt).toContain("Сверстать лендинг");
    expect(prompt).toContain("https://github.com/example/acme-saas");
    expect(prompt).toContain("Next.js, Prisma, SQLite");
    expect(prompt).toContain("Мобильная адаптация");
    expect(prompt).toContain("[x] Секция hero");
    expect(prompt).toContain("[ ] Мобильная адаптация");
  });

  it("не падает без описания, дедлайна и ссылок", () => {
    const prompt = buildPrompt(
      { ...issue, description: null, dueDate: null, checklist: [] },
      { ...project, repoUrl: null, stackNotes: null },
    );
    expect(prompt).toContain("ACM-12");
  });
});

describe("templateToQuickAddLine (SPEC 7.3.4)", () => {
  it("собирает строку, которую парсер разбирает обратно в те же поля", () => {
    const line = templateToQuickAddLine({
      title: "Ревью платежного модуля",
      body: "Проверить вебхуки и возвраты.",
      type: "BUG",
      labels: ["Backend", "#важное"],
    });

    const parsed = parseQuickAdd(line);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.title).toBe("Ревью платежного модуля");
    expect(parsed.value.type).toBe("BUG");
    expect(parsed.value.labels).toEqual(["backend", "важное"]);
    expect(parsed.value.description).toBe("Проверить вебхуки и возвраты.");
  });

  it("опускает пустые части: без описания, меток и типа", () => {
    expect(templateToQuickAddLine({ title: "Дежурство" })).toBe("Дежурство");
    expect(
      templateToQuickAddLine({ title: "  Дежурство  ", body: "  ", labels: [] }),
    ).toBe("Дежурство");
    // Тип TASK тоже попадает строку — парсер вернёт его без изменений.
    expect(templateToQuickAddLine({ title: "Дежурство", type: "TASK" })).toBe("Дежурство TASK");
  });

  it("сохраняет многострочное описание после разделителя --", () => {
    const line = templateToQuickAddLine({
      title: "Релиз",
      body: "1. Собрать\n2. Задеплоить",
      type: "CHORE",
    });
    const parsed = parseQuickAdd(line);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.description).toBe("1. Собрать\n2. Задеплоить");
    expect(parsed.value.type).toBe("CHORE");
  });
});