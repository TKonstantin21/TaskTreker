import { z } from "zod";
import { ISSUE_STATUSES, ISSUE_TYPES, PRIORITIES } from "./constants";

/**
 * Форматы импорта/экспорта задач (SPEC 6.6, 7.2.5).
 *
 * Три формата выгрузки:
 *  - `json` — `{ meta, issues }`, round-trip без потерь (полный DTO задачи);
 *  - `md`   — разделы `## KEY Заголовок` со скрытым комментарием-метаданными
 *             и чек-листом `- [ ]`, round-trip без потерь; файл читаем человеком
 *             и подходит для переноса «накопленных задач из Markdown-чек-листа»;
 *  - `csv`  — колонки SPEC 6.6 (UTF-8 BOM, разделитель `;`), для Excel/Numbers;
 *             описание и чек-лист в CSV не входят (round-trip для CSV не обязателен).
 *
 * Разборчики терпимы к файлам, написанным руками: секции `## ` без метаданных,
 * обычный чек-лист `- [ ] ...` без секций, заголовки и пустые строки.
 *
 * Чистая логика без побочных эффектов — вся она покрыта юнит-тестами
 * (включая round-trip: tests/import-export.test.ts).
 */

export const EXPORT_FORMATS = ["json", "md", "csv"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const IMPORT_MODES = ["skip", "duplicate"] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];

/** Лимит задач за один импорт (SPEC 6.6). */
export const IMPORT_LIMIT = 500;

/** Версия формата JSON-выгрузки (meta.version). */
export const EXPORT_META_VERSION = 1;

export type ExportedChecklistItem = { text: string; done: boolean };

/** DTO задачи для выгрузки: только то, что переносится между инсталляциями. */
export type ExportedIssue = {
  key: string;
  title: string;
  description: string | null;
  type: (typeof ISSUE_TYPES)[number];
  status: (typeof ISSUE_STATUSES)[number];
  priority: (typeof PRIORITIES)[number];
  labels: string[];
  estimateMin: number | null;
  dueDate: string | null;
  createdAt: string | null;
  completedAt: string | null;
  checklist: ExportedChecklistItem[];
};

export type ExportMeta = {
  version: number;
  exportedAt: string;
  project: string | null;
};

export type ParseError = { line: number; message: string };
export type ParseResult = { issues: ExportedIssue[]; errors: ParseError[] };

export function isExportFormat(value: string | undefined | null): value is ExportFormat {
  return typeof value === "string" && (EXPORT_FORMATS as readonly string[]).includes(value);
}

export function isImportMode(value: string | undefined | null): value is ImportMode {
  return typeof value === "string" && (IMPORT_MODES as readonly string[]).includes(value);
}

// ---------------------------------------------------------------- схема строки

const parseableDate = (value: string) => !Number.isNaN(Date.parse(value));

/** Пустая строка «нет значения» — как в validation.ts. */
const emptyToNull = (value: unknown) => (value === "" || value === undefined ? null : value);

const nullableDate = z.preprocess(
  emptyToNull,
  z.string().refine(parseableDate, "Некорректная дата").nullable(),
);

const nullableInt = z.preprocess(
  (value) => {
    if (value === "" || value === undefined || value === null) return null;
    return typeof value === "number" ? value : Number(value);
  },
  z
    .number({ invalid_type_error: "Оценка должна быть числом минут" })
    .int("Оценка должна быть целым числом минут")
    .min(0, "Оценка не может быть отрицательной")
    .max(60000, "Оценка слишком большая")
    .nullable(),
);

/** Одна задача, как она приходит из любого формата, — с дефолтами под ручной импорт. */
export const exportedIssueSchema = z.object({
  key: z
    .string()
    .trim()
    .max(20, "Слишком длинный ключ")
    .regex(/^(|[A-Za-z][A-Za-z0-9]*-\d+)$/, "Ключ вида ACM-12")
    .default(""),
  title: z
    .string()
    .trim()
    .min(1, "Название задачи обязательно")
    .max(200, "Название задачи слишком длинное"),
  description: z.preprocess(
    (value) => (value === undefined || value === null || value === "" ? null : value),
    z.string().max(5000, "Описание задачи слишком длинное").nullable(),
  ),
  type: z.enum(ISSUE_TYPES).default("TASK"),
  status: z.enum(ISSUE_STATUSES).default("BACKLOG"),
  priority: z.enum(PRIORITIES).default("MEDIUM"),
  labels: z
    .preprocess(
      (value) => {
        if (value === undefined || value === null) return [];
        if (typeof value === "string") {
          return value
            .split(",")
            .map((item) => item.trim())
            .filter((item) => item !== "");
        }
        return value;
      },
      z.array(z.string().trim().min(1, "Пустая метка").max(50, "Метка слишком длинная")).max(20, "Слишком много меток"),
    )
    .default([]),
  estimateMin: nullableInt.default(null),
  dueDate: nullableDate.default(null),
  createdAt: nullableDate.default(null),
  completedAt: nullableDate.default(null),
  checklist: z
    .array(
      z.object({
        text: z.string().trim().min(1, "Пустой пункт чек-листа").max(500, "Пункт чек-листа слишком длинный"),
        done: z.boolean().default(false),
      }),
    )
    .max(200, "Слишком много пунктов чек-листа")
    .default([]),
});

type Row = { line: number; value: unknown };

/** Валидирует собранные строки и превращает их в отчёт разбора. */
function finalize(rows: Row[]): ParseResult {
  const issues: ExportedIssue[] = [];
  const errors: ParseError[] = [];
  for (const row of rows) {
    const parsed = exportedIssueSchema.safeParse(row.value);
    if (parsed.success) {
      issues.push(parsed.data);
      continue;
    }
    const first = parsed.error.issues[0];
    const path = first?.path.join(".") || "задача";
    errors.push({ line: row.line, message: `${path}: ${first?.message ?? "некорректная задача"}` });
  }
  return { issues, errors };
}

// ---------------------------------------------------------------- экспорт

/** Заголовок и пункты чек-листа — однострочные: так их однозначно читает парсер. */
function singleLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function toJsonExport(issues: ExportedIssue[], meta: ExportMeta): string {
  return `${JSON.stringify({ meta, issues }, null, 2)}\n`;
}

/** Скрытая строка-метаданные задачи в Markdown: JSON внутри HTML-комментария. */
function metaComment(issue: ExportedIssue): string {
  const descLines = issue.description ? issue.description.split("\n").length : 0;
  const meta = {
    status: issue.status,
    type: issue.type,
    priority: issue.priority,
    estimate: issue.estimateMin,
    due: issue.dueDate,
    labels: issue.labels,
    created: issue.createdAt,
    completed: issue.completedAt,
    descLines,
  };
  return `<!-- tt: ${JSON.stringify(meta)} -->`;
}

export function toMarkdownExport(issues: ExportedIssue[], meta: ExportMeta): string {
  const lines: string[] = [
    `# Задачи ${meta.project ?? "TaskTreker"}`,
    "",
    `Экспорт TaskTreker от ${meta.exportedAt}; задач: ${issues.length}.`,
    "",
  ];
  for (const issue of issues) {
    lines.push(`## ${[issue.key, singleLine(issue.title)].filter(Boolean).join(" ")}`, "");
    lines.push(metaComment(issue), "");
    if (issue.description) lines.push(issue.description, "");
    if (issue.checklist.length > 0) {
      lines.push("### Чек-лист", "");
      for (const item of issue.checklist) {
        lines.push(`- [${item.done ? "x" : " "}] ${singleLine(item.text)}`);
      }
      lines.push("");
    }
  }
  return lines.join("\n");
}

const CSV_COLUMNS = [
  "key",
  "title",
  "status",
  "type",
  "priority",
  "labels",
  "estimateMin",
  "dueDate",
  "createdAt",
  "completedAt",
] as const;

function csvCell(value: string): string {
  return /[";\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

export function toCsvExport(issues: ExportedIssue[]): string {
  const rows = [CSV_COLUMNS.join(";")];
  for (const issue of issues) {
    const cells: Record<(typeof CSV_COLUMNS)[number], string> = {
      key: issue.key,
      title: singleLine(issue.title),
      status: issue.status,
      type: issue.type,
      priority: issue.priority,
      labels: issue.labels.join(","),
      estimateMin: issue.estimateMin === null ? "" : String(issue.estimateMin),
      dueDate: issue.dueDate ?? "",
      createdAt: issue.createdAt ?? "",
      completedAt: issue.completedAt ?? "",
    };
    rows.push(CSV_COLUMNS.map((column) => csvCell(cells[column])).join(";"));
  }
  // UTF-8 BOM — чтобы Excel открывал кириллицу без ручных настроек (SPEC 6.4).
  return `\uFEFF${rows.join("\r\n")}\r\n`;
}

// ---------------------------------------------------------------- разбор: JSON

function parseJson(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { issues: [], errors: [{ line: 1, message: `Некорректный JSON: ${(e as Error).message}` }] };
  }

  if (Array.isArray(data)) return finalize(data.map((value, index) => ({ line: index + 1, value })));

  if (data && typeof data === "object" && Array.isArray((data as { issues?: unknown }).issues)) {
    return finalize(
      (data as { issues: unknown[] }).issues.map((value, index) => ({ line: index + 1, value })),
    );
  }
  return {
    issues: [],
    errors: [{ line: 1, message: "Ожидается массив задач или объект { meta, issues }" }],
  };
}

// ---------------------------------------------------------------- разбор: Markdown

const CHECKLIST_LINE = /^-\s\[[ xX]\]\s+(.*)$/;
const META_LINE = /^<!--\s*tt:\s*(\{[\s\S]*?\})\s*-->$/;

const metaSchema = z.object({
  status: z.enum(ISSUE_STATUSES).optional(),
  type: z.enum(ISSUE_TYPES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  estimate: z.number().int().nullish(),
  due: z.string().nullish(),
  labels: z.array(z.string()).optional(),
  created: z.string().nullish(),
  completed: z.string().nullish(),
  descLines: z.number().int().min(0).optional(),
});

/** Разбор секции `## KEY Заголовок`. */
function parseSection(
  lines: string[],
  start: number,
  end: number,
  rows: Row[],
  errors: ParseError[],
): void {
  const lineNo = start + 1;
  const heading = lines[start].slice(2).trim();
  const keyMatch = /^([A-Za-z][A-Za-z0-9]*-\d+)\s+(.*)$/.exec(heading);
  const key = keyMatch?.[1] ?? "";
  const title = (keyMatch?.[2] ?? heading).trim();

  if (title === "") {
    errors.push({ line: lineNo, message: "Пустое название задачи в заголовке секции" });
    return;
  }

  const body = lines.slice(start + 1, end);

  // Скрытая мета-строка: если она есть, но повреждена — сообщаем и пропускаем
  // задачу целиком: импортировать её с молча изменёнными полями нельзя.
  let metaIndex = -1;
  for (let i = 0; i < body.length; i += 1) {
    const match = META_LINE.exec(body[i]);
    if (match) {
      metaIndex = i;
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(match[1]);
      } catch (e) {
        errors.push({ line: lineNo, message: `Некорректная мета-строка: ${(e as Error).message}` });
        return;
      }
      const parsedMeta = metaSchema.safeParse(parsedJson);
      if (!parsedMeta.success) {
        errors.push({ line: lineNo, message: `Мета-строка: ${parsedMeta.error.issues[0]?.message}` });
        return;
      }
      break;
    }
  }
  const meta = metaIndex >= 0 ? parsedMetaValue(body, metaIndex) : null;

  // Описание: с метой — точное число строк (descLines), без меты — до первого
  // пункта чек-листа или заголовка третьего уровня.
  let description: string | null = null;
  let scanFrom = 0;
  if (meta) {
    let cursor = metaIndex + 1;
    if (body[cursor] === "") cursor += 1;
    if (meta.descLines !== undefined) {
      description = body.slice(cursor, cursor + meta.descLines).join("\n");
      if (description === "") description = null;
      scanFrom = cursor + meta.descLines;
    } else {
      scanFrom = cursor;
    }
  }
  if (metaIndex < 0 || meta?.descLines === undefined) {
    let cursor = metaIndex >= 0 ? metaIndex + 1 : 0;
    while (
      cursor < body.length &&
      !CHECKLIST_LINE.test(body[cursor]) &&
      !/^###\s+/.test(body[cursor])
    ) {
      cursor += 1;
    }
    const heuristics = body
      .slice(metaIndex >= 0 ? metaIndex + 1 : 0, cursor)
      .join("\n")
      .replace(/^\n+|\n+$/g, "");
    description = heuristics === "" ? null : heuristics;
    scanFrom = cursor;
  }

  const checklist: ExportedChecklistItem[] = [];
  for (let i = scanFrom; i < body.length; i += 1) {
    const match = CHECKLIST_LINE.exec(body[i]);
    if (match) checklist.push({ text: match[1].trim(), done: /\[[xX]\]/.test(body[i]) });
  }

  rows.push({
    line: lineNo,
    value: {
      key,
      title,
      description,
      type: meta?.type,
      status: meta?.status,
      priority: meta?.priority,
      labels: meta?.labels,
      estimateMin: meta?.estimate,
      dueDate: meta?.due,
      createdAt: meta?.created,
      completedAt: meta?.completed,
      checklist,
    },
  });
}

/** Распарсенная мета-строка секции (вызывается только после успешного разбора). */
function parsedMetaValue(body: string[], metaIndex: number): z.infer<typeof metaSchema> | null {
  const match = META_LINE.exec(body[metaIndex]);
  if (!match) return null;
  const parsed = metaSchema.safeParse(JSON.parse(match[1]));
  return parsed.success ? parsed.data : null;
}

/** Файл без секций: каждая строка чек-листа — задача; остальные строки тоже читаем. */
function parsePlainLines(lines: string[]): ParseResult {
  const rows: Row[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed === "") continue;
    if (trimmed.startsWith("<!--")) continue;
    if (/^#{1,6}\s/.test(trimmed)) continue;

    const checklist = CHECKLIST_LINE.exec(trimmed);
    if (checklist) {
      const done = /\[[xX]\]/.test(trimmed);
      rows.push({ line: i + 1, value: { title: checklist[1].trim(), status: done ? "DONE" : "BACKLOG" } });
      continue;
    }
    rows.push({ line: i + 1, value: { title: trimmed, status: "BACKLOG" } });
  }
  if (rows.length === 0) {
    return {
      issues: [],
      errors: [{ line: 1, message: "Задачи не найдены: ожидались секции «## Заголовок» или список «- [ ] ...»" }],
    };
  }
  return finalize(rows);
}

function parseMarkdown(text: string): ParseResult {
  const lines = text.split(/\r?\n/);
  const sectionStarts = findSectionStarts(lines);

  if (sectionStarts.length === 0) return parsePlainLines(lines);

  const rows: Row[] = [];
  const errors: ParseError[] = [];
  for (let s = 0; s < sectionStarts.length; s += 1) {
    const start = sectionStarts[s];
    const end = s + 1 < sectionStarts.length ? sectionStarts[s + 1] : lines.length;
    parseSection(lines, start, end, rows, errors);
  }
  const result = finalize(rows);
  const merged = [...errors, ...result.errors].sort((a, b) => a.line - b.line);
  return { issues: result.issues, errors: merged };
}

/**
 * Номера строк-заголовков секций. Описание внутри секции может само содержать
 * строки `## ...` — если у секции есть мета-строка с descLines, содержимое
 * описания пропускается и за секцией не считается.
 */
function findSectionStarts(lines: string[]): number[] {
  const starts: number[] = [];
  let i = 0;
  while (i < lines.length) {
    if (!/^##\s/.test(lines[i])) {
      i += 1;
      continue;
    }
    starts.push(i);

    // Мета-строка в экспорте стоит в трёх строках после заголовка
    // (заголовок, пустая, мета); дальше — содержимое описания.
    let cursor = i + 1;
    let advanced = false;
    const windowEnd = Math.min(i + 7, lines.length);
    for (let j = cursor; j < windowEnd; j += 1) {
      if (/^##\s/.test(lines[j])) break;
      const match = META_LINE.exec(lines[j]);
      if (!match) continue;
      let descLines = 0;
      try {
        const parsed = metaSchema.safeParse(JSON.parse(match[1]));
        descLines = parsed.success ? (parsed.data.descLines ?? 0) : 0;
      } catch {
        descLines = 0;
      }
      cursor = j + 1;
      if (lines[cursor] === "") cursor += 1;
      cursor += descLines;
      advanced = true;
      break;
    }
    i = advanced ? Math.max(i + 1, cursor) : i + 1;
  }
  return starts;
}

// ---------------------------------------------------------------- разбор: CSV

type CsvRow = { cells: string[]; line: number };

/** Разбор CSV по RFC 4180 (кавычки, экранирование "", переносы внутри полей). */
function parseCsvRows(text: string): CsvRow[] {
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;

  const pushField = () => {
    cells.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    rows.push({ cells, line: rowLine });
    cells = [];
    rowLine = line;
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (char === "\n") line += 1;
        field += char;
      }
      continue;
    }
    if (char === '"' && field === "") {
      inQuotes = true;
    } else if (char === ";") {
      pushField();
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      line += 1;
      pushRow();
      rowLine = line;
    } else {
      field += char;
    }
  }
  if (field !== "" || cells.length > 0) pushRow();
  return rows;
}

function parseCsv(text: string): ParseResult {
  const rows = parseCsvRows(text.replace(/\s+$/, "")).filter((row) => row.cells.some((cell) => cell !== ""));
  if (rows.length === 0) {
    return { issues: [], errors: [{ line: 1, message: "Пустой CSV-файл" }] };
  }

  const header = rows[0].cells.map((cell) => cell.trim());
  const column = (name: string) => header.indexOf(name);
  if (column("title") < 0) {
    return { issues: [], errors: [{ line: 1, message: "В первой строке нет колонки title" }] };
  }

  const out: Row[] = [];
  for (const row of rows.slice(1)) {
    const get = (name: string) => {
      const index = column(name);
      return index >= 0 && index < row.cells.length ? row.cells[index] : "";
    };
    out.push({
      line: row.line,
      value: {
        key: get("key"),
        title: get("title"),
        status: get("status") || undefined,
        type: get("type") || undefined,
        priority: get("priority") || undefined,
        labels: get("labels"),
        estimateMin: get("estimateMin"),
        dueDate: get("dueDate"),
        createdAt: get("createdAt"),
        completedAt: get("completedAt"),
        checklist: [],
      },
    });
  }
  if (out.length === 0) {
    return { issues: [], errors: [{ line: 1, message: "В CSV нет ни одной строки с задачей" }] };
  }
  return finalize(out);
}

// ---------------------------------------------------------------- вход

/** Разбирает файл импорта в задачи + отчёт об ошибках по номерам строк (SPEC 6.6). */
export function parseImport(content: string, format: ExportFormat): ParseResult {
  const text = content.replace(/^\uFEFF/, "");
  if (text.trim() === "") {
    return { issues: [], errors: [{ line: 1, message: "Файл пуст" }] };
  }
  if (format === "json") return parseJson(text);
  if (format === "csv") return parseCsv(text);
  return parseMarkdown(text);
}
