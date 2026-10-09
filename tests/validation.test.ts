import { describe, expect, it } from "vitest";

import {
  createIssueSchema,
  createProjectSchema,
  updateIssueSchema,
  updateProjectSchema,
  issueFilterSchema,
  issueStatusSchema,
  issueTypeSchema,
  prioritySchema,
  projectKeySchema,
  quickAddSchema,
  commentSchema,
  linkSchema,
  zodFields,
} from "@/lib/validation";

describe("projectKeySchema (SPEC 6.1)", () => {
  it("принимает заглавные буквы и цифры, начинается с буквы", () => {
    expect(projectKeySchema.parse("ACM")).toBe("ACM");
    expect(projectKeySchema.parse("WEB2")).toBe("WEB2");
    expect(projectKeySchema.parse("  ACM  ")).toBe("ACM");
  });

  it("отклоняет неверный регистр, длину и старт с цифры", () => {
    expect(projectKeySchema.safeParse("acm").success).toBe(false);
    expect(projectKeySchema.safeParse("A").success).toBe(false);
    expect(projectKeySchema.safeParse("ABCDEFGHI").success).toBe(false);
    expect(projectKeySchema.safeParse("1ABC").success).toBe(false);
    expect(projectKeySchema.safeParse("AC M").success).toBe(false);
  });
});

describe("enum-схемы задач (SPEC 5.3/5.4)", () => {
  it("использует канонические значения", () => {
    expect(issueTypeSchema.parse("BUG")).toBe("BUG");
    expect(issueStatusSchema.parse("IN_REVIEW")).toBe("IN_REVIEW");
    expect(prioritySchema.parse("URGENT")).toBe("URGENT");
  });

  it("чужие значения из других версий ТЗ отклоняются", () => {
    expect(issueTypeSchema.safeParse("EPIC").success).toBe(false);
    expect(issueTypeSchema.safeParse("STORY").success).toBe(false);
    expect(prioritySchema.safeParse("CRITICAL").success).toBe(false);
    expect(issueStatusSchema.safeParse("BLOCKED").success).toBe(false);
  });
});

describe("createProjectSchema / updateProjectSchema", () => {
  it("создаёт проект с цветом по умолчанию и trim полей", () => {
    const project = createProjectSchema.parse({ name: "  Сайт  ", key: " WEB " });
    expect(project.name).toBe("Сайт");
    expect(project.key).toBe("WEB");
    expect(project.color).toBe("#6366f1");
  });

  it("пустая строка в опциональных полях превращается в null", () => {
    const project = createProjectSchema.parse({
      name: "Сайт",
      key: "WEB",
      description: "",
      repoUrl: "",
    });
    expect(project.description).toBeNull();
    expect(project.repoUrl).toBeNull();
    expect(project.stackNotes).toBeUndefined();
  });

  it("проверяет обязательные поля, цвет и wipLimit", () => {
    expect(createProjectSchema.safeParse({ key: "WEB" }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "", key: "WEB" }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "Сайт", key: "WEB", color: "blue" }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "Сайт", key: "WEB", wipLimit: 0 }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "Сайт", key: "WEB", wipLimit: 1000 }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "Сайт", key: "WEB", wipLimit: 5 }).success).toBe(true);
  });

  it("обновление — частичное, пустой объект допустим", () => {
    expect(updateProjectSchema.parse({})).toEqual({});
    expect(updateProjectSchema.parse({ wipLimit: 3 }).wipLimit).toBe(3);
    expect(updateProjectSchema.safeParse({ wipLimit: 0 }).success).toBe(false);
  });

  it("не пропускает неизвестные поля", () => {
    const parsed = createProjectSchema.parse({ name: "Сайт", key: "WEB", extra: 1 });
    expect("extra" in parsed).toBe(false);
  });
});

describe("createIssueSchema (SPEC 6.2)", () => {
  it("обязательны title и projectId, enum'ы необязательны", () => {
    const issue = createIssueSchema.parse({ title: "  Сделать X  ", projectId: "ACM" });
    expect(issue.title).toBe("Сделать X");
    expect(issue.type).toBeUndefined();
    expect(issue.status).toBeUndefined();
    expect(issue.dueDate).toBeUndefined();
  });

  it("отклоняет пустой title и отсутствующий проект", () => {
    expect(createIssueSchema.safeParse({ projectId: "ACM" }).success).toBe(false);
    expect(createIssueSchema.safeParse({ title: "   ", projectId: "ACM" }).success).toBe(false);
    expect(createIssueSchema.safeParse({ title: "x" }).success).toBe(false);
  });

  it("нормализует description, дедлайн и чек-лист", () => {
    const issue = createIssueSchema.parse({
      title: "x",
      projectId: "ACM",
      description: "",
      dueDate: "",
      checklist: [{ text: "  пункт  " }],
    });
    expect(issue.description).toBeNull();
    expect(issue.dueDate).toBeNull();
    expect(issue.checklist).toEqual([{ text: "пункт", done: false }]);
  });

  it("дедлайн принимает строку и Date, Date выходит в ISO", () => {
    expect(createIssueSchema.parse({ title: "x", projectId: "p", dueDate: "2026-02-03" }).dueDate).toBe("2026-02-03");
    expect(
      createIssueSchema.parse({ title: "x", projectId: "p", dueDate: new Date("2026-01-01T00:00:00Z") }).dueDate,
    ).toBe("2026-01-01T00:00:00.000Z");
  });

  it("проверяет лимиты: оценка, метки, пустой пункт чек-листа", () => {
    expect(createIssueSchema.safeParse({ title: "x", projectId: "p", estimateMin: -1 }).success).toBe(false);
    expect(createIssueSchema.safeParse({ title: "x", projectId: "p", estimateMin: 1.5 }).success).toBe(false);
    expect(createIssueSchema.safeParse({ title: "x", projectId: "p", estimateMin: 30 }).success).toBe(true);
    expect(
      createIssueSchema.safeParse({ title: "x", projectId: "p", labels: Array.from({ length: 21 }, (_, i) => `l${i}`) })
        .success,
    ).toBe(false);
    expect(createIssueSchema.safeParse({ title: "x", projectId: "p", labels: [""] }).success).toBe(false);
    expect(createIssueSchema.safeParse({ title: "x", projectId: "p", checklist: [{ text: "" }] }).success).toBe(false);
  });

  it("обновление — частичное", () => {
    expect(updateIssueSchema.parse({})).toEqual({});
    expect(updateIssueSchema.parse({ priority: "LOW" }).priority).toBe("LOW");
    expect(updateIssueSchema.safeParse({ priority: "CRITICAL" }).success).toBe(false);
  });
});

describe("issueFilterSchema (SPEC 7.1.7)", () => {
  it("пустой запрос получает значения по умолчанию", () => {
    expect(issueFilterSchema.parse({})).toEqual({
      statuses: [],
      priorities: [],
      types: [],
      labels: [],
      labelMode: "any",
      search: "",
      due: "",
      sprint: "",
      sort: "manual",
      limit: 50,
    });
  });

  it("список enum принимает строку через запятую и массив, регистр не важен", () => {
    expect(issueFilterSchema.parse({ statuses: "todo, GARBAGE, in_progress" }).statuses).toEqual([
      "TODO",
      "IN_PROGRESS",
    ]);
    expect(issueFilterSchema.parse({ priorities: ["high", "urgent"] }).priorities).toEqual(["HIGH", "URGENT"]);
    expect(issueFilterSchema.parse({ types: null }).types).toEqual([]);
  });

  it("метки сохраняют регистр, но чистятся от пустых", () => {
    expect(issueFilterSchema.parse({ labels: "Frontend, , backend" }).labels).toEqual(["Frontend", "backend"]);
  });

  it("labelMode: только строгое all, иначе any", () => {
    expect(issueFilterSchema.parse({ labelMode: "all" }).labelMode).toBe("all");
    expect(issueFilterSchema.parse({ labelMode: "ALL" }).labelMode).toBe("any");
    expect(issueFilterSchema.parse({}).labelMode).toBe("any");
  });

  it("due и sort отбрасывают неизвестные значения, search подрезается", () => {
    expect(issueFilterSchema.parse({ due: "today" }).due).toBe("today");
    expect(issueFilterSchema.parse({ due: "yesterday" }).due).toBe("");
    expect(issueFilterSchema.parse({ sprint: "empty" }).sprint).toBe("empty");
    expect(issueFilterSchema.parse({ sprint: "clxyz0001" }).sprint).toBe("clxyz0001");
    expect(issueFilterSchema.parse({ sprint: 123 }).sprint).toBe("");
    expect(issueFilterSchema.parse({ sprint: "  clxyz0001  " }).sprint).toBe("clxyz0001");
    expect(issueFilterSchema.parse({ sort: "priority" }).sort).toBe("priority");
    expect(issueFilterSchema.parse({ sort: "nope" }).sort).toBe("manual");
    expect(issueFilterSchema.parse({ search: "  юнит-тесты  " }).search).toBe("юнит-тесты");
    expect(issueFilterSchema.parse({ search: 123 }).search).toBe("");
  });

  it("limit коэрсится и ограничен", () => {
    expect(issueFilterSchema.parse({ limit: "25" }).limit).toBe(25);
    expect(issueFilterSchema.parse({}).limit).toBe(50);
    expect(issueFilterSchema.safeParse({ limit: 0 }).success).toBe(false);
    expect(issueFilterSchema.safeParse({ limit: 1001 }).success).toBe(false);
    expect(issueFilterSchema.safeParse({ limit: "abc" }).success).toBe(false);
  });
});

describe("quickAddSchema, commentSchema, linkSchema", () => {
  it("быстрое добавление: trim и допустимые статусы", () => {
    expect(quickAddSchema.parse({ input: "  Сделать  " })).toEqual({ input: "Сделать" });
    expect(quickAddSchema.parse({ input: "x", status: "BACKLOG" }).status).toBe("BACKLOG");
    expect(quickAddSchema.safeParse({ input: "" }).success).toBe(false);
    expect(quickAddSchema.safeParse({ input: "x", status: "DONE" }).success).toBe(false);
  });

  it("комментарий: непустой и до 5000 символов", () => {
    expect(commentSchema.parse({ body: "  привет  " }).body).toBe("привет");
    expect(commentSchema.safeParse({ body: "" }).success).toBe(false);
    expect(commentSchema.safeParse({}).success).toBe(false);
    expect(commentSchema.safeParse({ body: "я".repeat(5001) }).success).toBe(false);
  });

  it("связь: только известные типы", () => {
    expect(linkSchema.parse({ toKey: "ACM-1", type: "BLOCKS" })).toEqual({ toKey: "ACM-1", type: "BLOCKS" });
    expect(linkSchema.safeParse({ toKey: "ACM-1", type: "PARENT" }).success).toBe(false);
    expect(linkSchema.safeParse({ toKey: "", type: "BLOCKS" }).success).toBe(false);
  });
});

describe("zodFields (SPEC 6.3)", () => {
  it("собирает первую ошибку каждого поля", () => {
    const result = createIssueSchema.safeParse({ title: "", projectId: "" });
    expect(result.success).toBe(false);
    if (result.success) return;
    const fields = zodFields(result.error);
    expect(fields.title).toBeTruthy();
    expect(fields.projectId).toBeTruthy();
    expect(Object.keys(fields)).toHaveLength(2);
  });

  it("ошибка на корне получает ключ _root", () => {
    const result = commentSchema.safeParse(42);
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(zodFields(result.error)._root).toBeTruthy();
  });
});
