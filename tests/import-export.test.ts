import { describe, expect, it } from "vitest";
import {
  EXPORT_META_VERSION,
  IMPORT_LIMIT,
  isExportFormat,
  isImportMode,
  parseImport,
  toCsvExport,
  toJsonExport,
  toMarkdownExport,
  type ExportMeta,
  type ExportedIssue,
} from "@/lib/import-export";

const meta: ExportMeta = {
  version: EXPORT_META_VERSION,
  exportedAt: "2026-10-08T09:30:00.000Z",
  project: "ACM",
};

/** Набор, намеренно бьющий по краям форматов. */
function fixture(): ExportedIssue[] {
  return [
    {
      key: "ACM-12",
      title: "Добавить тёмную тему",
      description:
        "Описание с ## подзаголовком\nи строкой `- [ ] не задача`\nи комментарием <!-- tt: мусор -->\n\nпосле пустой строки",
      type: "FEATURE",
      status: "IN_PROGRESS",
      priority: "HIGH",
      labels: ["frontend", "клиент-acme"],
      estimateMin: 120,
      dueDate: "2026-11-01T00:00:00.000Z",
      createdAt: "2026-10-01T10:00:00.000Z",
      completedAt: null,
      checklist: [
        { text: "Сверстать макет", done: true },
        { text: "Проверить на телефоне", done: false },
      ],
    },
    {
      key: "ACM-13",
      title: "Починить кнопку; со \"кавычками\"",
      description: null,
      type: "BUG",
      status: "DONE",
      priority: "URGENT",
      labels: [],
      estimateMin: null,
      dueDate: null,
      createdAt: "2026-10-02T08:15:00.000Z",
      completedAt: "2026-10-05T12:00:00.000Z",
      checklist: [],
    },
    {
      key: "ACM-14",
      title: "Однострочная задача",
      description: "Короткое описание",
      type: "TASK",
      status: "BACKLOG",
      priority: "LOWEST",
      labels: ["infra"],
      estimateMin: 30,
      dueDate: null,
      createdAt: "2026-10-03T00:00:00.000Z",
      completedAt: null,
      checklist: [],
    },
  ];
}

describe("JSON: экспорт → импорт (round-trip, SPEC 6.6)", () => {
  it("задачи восстанавливаются без потерь", () => {
    const issues = fixture();
    const result = parseImport(toJsonExport(issues, meta), "json");
    expect(result.errors).toEqual([]);
    expect(result.issues).toEqual(issues);
  });

  it("принимается и чистый массив без meta", () => {
    const issues = fixture();
    const result = parseImport(JSON.stringify(issues), "json");
    expect(result.errors).toEqual([]);
    expect(result.issues).toEqual(issues);
  });

  it("повреждённый JSON — ошибка на первой строке", () => {
    const result = parseImport("{ так не json", "json");
    expect(result.issues).toEqual([]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].line).toBe(1);
    expect(result.errors[0].message).toMatch(/Некорректный JSON/);
  });

  it("не-массив — понятная ошибка", () => {
    const result = parseImport(JSON.stringify({ foo: 1 }), "json");
    expect(result.issues).toEqual([]);
    expect(result.errors[0].message).toMatch(/issues/);
  });

  it("невалидная задача внутри файла даёт ошибку по позиции", () => {
    const result = parseImport(JSON.stringify([{ title: "Ок" }, { title: "" }, { title: "Тоже ок" }]), "json");
    expect(result.issues).toHaveLength(2);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].line).toBe(2);
  });
});

describe("Markdown: экспорт → импорт (round-trip, SPEC 6.6)", () => {
  it("задачи восстанавливаются без потерь, включая чек-листы, метки и оценки", () => {
    const issues = fixture();
    const result = parseImport(toMarkdownExport(issues, meta), "md");
    expect(result.errors).toEqual([]);
    expect(result.issues).toEqual(issues);
  });

  it("повторный экспорт идентичен исходному файлу", () => {
    const issues = fixture();
    const first = toMarkdownExport(issues, meta);
    const restored = parseImport(first, "md").issues;
    const second = toMarkdownExport(restored, meta);
    // meta.exportedAt намеренно одинаков — сравниваем тело выгрузки.
    expect(second).toBe(first);
  });

  it("описание из нескольких строк с служебными строками не ломает разбор", () => {
    const issues: ExportedIssue[] = [
      {
        ...fixture()[0],
        description: "## Не новая задача\n### Чек-лист тоже нет\n<!-- tt: ложь -->",
        checklist: [{ text: "Реальный пункт", done: false }],
      },
    ];
    const result = parseImport(toMarkdownExport(issues, meta), "md");
    expect(result.errors).toEqual([]);
    expect(result.issues).toEqual(issues);
  });

  it("пустое описание экспортируется как null", () => {
    const issues: ExportedIssue[] = [{ ...fixture()[1], description: null }];
    const result = parseImport(toMarkdownExport(issues, meta), "md");
    expect(result.issues[0].description).toBeNull();
  });
});

describe("Markdown: ручные файлы (сценарий «перенос накопленных задач»)", () => {
  it("секции без мета-строки: описание до чек-листа, дефолты полей", () => {
    const file = [
      "## Настроить бэкапы",
      "",
      "Раз в сутки, хранить 30 дней.",
      "",
      "### Чек-лист",
      "- [x] Написать скрипт",
      "- [ ] Проверить восстановление",
      "",
      "## Вторая задача",
    ].join("\n");

    const result = parseImport(file, "md");
    expect(result.errors).toEqual([]);
    expect(result.issues).toHaveLength(2);
    expect(result.issues[0]).toMatchObject({
      key: "",
      title: "Настроить бэкапы",
      description: "Раз в сутки, хранить 30 дней.",
      status: "BACKLOG",
      type: "TASK",
      checklist: [
        { text: "Написать скрипт", done: true },
        { text: "Проверить восстановление", done: false },
      ],
    });
    expect(result.issues[1].description).toBeNull();
  });

  it("заголовок с ключом раскладывается на ключ и название", () => {
    const result = parseImport("## ACM-9 Сделать кнопку", "md");
    expect(result.issues[0].key).toBe("ACM-9");
    expect(result.issues[0].title).toBe("Сделать кнопку");
  });

  it("обычный чек-лист без секций: строка = задача, [x] = DONE", () => {
    const file = ["# Список дел", "", "- [ ] купить хлеб", "- [x] отчитаться клиенту"].join("\n");
    const result = parseImport(file, "md");
    expect(result.errors).toEqual([]);
    expect(result.issues).toHaveLength(2);
    expect(result.issues[0]).toMatchObject({ title: "купить хлеб", status: "BACKLOG" });
    expect(result.issues[1]).toMatchObject({ title: "отчитаться клиенту", status: "DONE" });
  });

  it("заголовок раздела в обычном списке не становится задачей", () => {
    const result = parseImport("# Просто список\n\n- [ ] одна", "md");
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].title).toBe("одна");
  });

  it("пустой заголовок секции — ошибка с номером строки", () => {
    const result = parseImport("текст\n\n## \n", "md");
    expect(result.issues).toEqual([]);
    expect(result.errors[0]).toMatchObject({ line: 3 });
  });

  it("битая мета-строка — задача пропускается с ошибкой", () => {
    const result = parseImport('## ACM-1 Задача\n\n<!-- tt: {сломано} -->', "md");
    expect(result.issues).toEqual([]);
    expect(result.errors[0].line).toBe(1);
    expect(result.errors[0].message).toMatch(/мета-строка/i);
  });

  it("неизвестный статус в мета-строке — ошибка", () => {
    const result = parseImport('## ACM-1 Задача\n\n<!-- tt: {"status":"TELEPORT"} -->', "md");
    expect(result.issues).toEqual([]);
    expect(result.errors[0].message).toMatch(/Мета-строка/);
  });

  it("файл без задач — ошибка", () => {
    const result = parseImport("# Только заголовок\n", "md");
    expect(result.issues).toEqual([]);
    expect(result.errors[0].message).toMatch(/Задачи не найдены/);
  });
});

describe("CSV: экспорт → импорт (SPEC 6.6)", () => {
  it("колонки и значения сохраняются; описание и чек-лист не входят в формат", () => {
    const issues = fixture();
    const result = parseImport(toCsvExport(issues), "csv");
    expect(result.errors).toEqual([]);
    expect(result.issues).toHaveLength(issues.length);
    result.issues.forEach((issue, index) => {
      expect(issue).toMatchObject({
        key: issues[index].key,
        title: issues[index].title,
        status: issues[index].status,
        type: issues[index].type,
        priority: issues[index].priority,
        labels: issues[index].labels,
        estimateMin: issues[index].estimateMin,
        dueDate: issues[index].dueDate,
        createdAt: issues[index].createdAt,
        completedAt: issues[index].completedAt,
        description: null,
        checklist: [],
      });
    });
  });

  it("BOM и разделитель ; — как требует SPEC 6.4", () => {
    const csv = toCsvExport(fixture());
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.replace(/^\uFEFF/, "").split("\r\n")[0]).toBe(
      "key;title;status;type;priority;labels;estimateMin;dueDate;createdAt;completedAt",
    );
  });

  it("разделители и кавычки в заголовке не ломают разбор", () => {
    const issues: ExportedIssue[] = [
      { ...fixture()[1], title: 'слово; слово "слово" хвост' },
    ];
    const result = parseImport(toCsvExport(issues), "csv");
    expect(result.errors).toEqual([]);
    expect(result.issues[0].title).toBe('слово; слово "слово" хвост');
  });

  it("нет колонки title — ошибка в первой строке", () => {
    const result = parseImport("key;status\nACM-1;TODO", "csv");
    expect(result.issues).toEqual([]);
    expect(result.errors[0].line).toBe(1);
  });

  it("нечисловая оценка — ошибка с номером строки", () => {
    const result = parseImport("key;title;estimateMin\nACM-1;Задача;полтора часа", "csv");
    expect(result.issues).toEqual([]);
    expect(result.errors[0].line).toBe(2);
    expect(result.errors[0].message).toMatch(/estimateMin/);
  });

  it("строка с ошибкой не мешает разобрать остальные", () => {
    const csv = "key;title;status\nACM-1;Хорошая;TODO\nACM-2;;TODO";
    const result = parseImport(csv, "csv");
    expect(result.issues).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].line).toBe(3);
  });
});

describe("общее поведение", () => {
  it("пустой файл — ошибка в любом формате", () => {
    for (const format of ["json", "md", "csv"] as const) {
      const result = parseImport("   \n  ", format);
      expect(result.issues).toEqual([]);
      expect(result.errors[0].message).toMatch(/пуст/i);
    }
  });

  it("BOM перед JSON разбирается", () => {
    const issues = fixture();
    const result = parseImport(`\uFEFF${toJsonExport(issues, meta)}`, "json");
    expect(result.errors).toEqual([]);
    expect(result.issues).toEqual(issues);
  });

  it("лимит импорта — 500 задач (SPEC 6.6)", () => {
    expect(IMPORT_LIMIT).toBe(500);
  });

  it("определители формата и режима", () => {
    expect(isExportFormat("md")).toBe(true);
    expect(isExportFormat("xml")).toBe(false);
    expect(isExportFormat(undefined)).toBe(false);
    expect(isImportMode("skip")).toBe(true);
    expect(isImportMode("merge")).toBe(false);
  });
});
