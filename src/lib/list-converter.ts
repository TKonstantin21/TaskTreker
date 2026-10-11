import { IMPORT_LIMIT, EXPORT_META_VERSION, type ExportedIssue, type ExportFormat, type ExportMeta, toJsonExport, toMarkdownExport, toCsvExport } from "./import-export";
import { type IssueStatusCode, type PriorityCode } from "./constants";

/**
 * Конвертер произвольных списков задач в форматы импорта (SPEC 6.6, «вставка
 * из буфера»): превращает сырой текст (Trello-выгрузки, колонки «Колонка 1
 * (To Do):», буллеты, «Заголовок: описание», метки «блокер», чек-листы
 * «- [ ]») в структурированные задачи, которые затем сериализуются в JSON /
 * Markdown / CSV и идут в штатный конвейер импорта (предпросмотр → запись).
 *
 * Эвристики намеренно терпимы: нераспознанные строки попадают в warnings,
 * а не теряются молча. Чистая логика без побочных эффектов, покрыта тестами
 * (tests/list-converter.test.ts).
 */

export type ConvertedList = {
  issues: ExportedIssue[];
  /** Предупреждения разбора: нераспознанные колонки, усечения и т.п. */
  warnings: string[];
};

const SECTION_STATUS: { pattern: RegExp; status: IssueStatusCode }[] = [
  { pattern: /cancel|отмен|отклон|wont\s*fix|убрано|в\s*мусор/i, status: "CANCELED" },
  // «To Do (Готово к работе)» — проверяем до DONE, иначе «Готово» из скобок даёт ложный статус.
  { pattern: /to\s*do|к\s*выполнению|сделать|в\s*планах/i, status: "TODO" },
  { pattern: /done|готово|выполнено|закончено|finished|shipped/i, status: "DONE" },
  { pattern: /review|проверк|согласован|\bqa\b|тестир/i, status: "IN_REVIEW" },
  { pattern: /in\s*progress|в\s*работе|делается|в\s*процессе|doing/i, status: "IN_PROGRESS" },
  { pattern: /backlog|бэклог|багажник|отложено|someday|icebox/i, status: "BACKLOG" },
];

function matchStatus(text: string): IssueStatusCode | null {
  for (const { pattern, status } of SECTION_STATUS) {
    if (pattern.test(text)) return status;
  }
  return null;
}

/** Убирает эмодзи и прочую декоративную мишуру в начале строки: «📥 Колонка 1» → «Колонка 1». Скобки `[...]` сохраняются — в них маркеры вроде `[КЛЮЧЕВАЯ]`. */
function stripDecor(text: string): string {
  return text.replace(/^[^\p{L}\p{N}[\]]+/u, "");
}

// Отступ ≥ 2 пробелов у буллета — вложенная строка (кандидат в чек-лист).
const BULLET = /^(\s*)(?:[-*•–—]|\d+[.)])\s+(.*)$/;
const CHECKBOX = /^\[([ xX])\]\s+(.*)$/;
// Заголовок-разделитель задачи: «Задача 1.1: …», «Task 2: …», «Шаг 3 …».
const TASK_HEADER = /^(?:задача|task|шаг|step)\s*[\d.]+\s*[:.\-–—]?\s*(.*)$/i;

/** Строка-заголовок колонки: «Колонка 1 (To Do):», «В работе:», «Done» и т.п. */
function isSectionLine(line: string): boolean {
  // \b не работает с кириллицей (\w = только ASCII) — используем lookahead.
  if (/^(?:колонка|column|секция|раздел)(?![\p{L}\p{N}])/iu.test(line)) return true;
  if (!line.endsWith(":")) return false;
  if (line.length <= 40 && matchStatus(line)) return true;
  // Короткий заголовок без двоеточий внутри: «Планы:», «На следующую неделю:».
  return line.length <= 40 && !line.slice(0, -1).includes(":") && /^[^\s].*:$/.test(line);
}

/** «Заголовок: описание» / «Заголовок — описание» → пара title/description. */
function splitTitleDescription(text: string): { title: string; description: string | null } {
  const colon = text.indexOf(": ");
  if (colon > 0 && colon < 120) {
    return { title: text.slice(0, colon).trim(), description: text.slice(colon + 2).trim() || null };
  }
  const dash = text.match(/^(.{3,120}?)\s+[—–]\s+(\S.*)$/);
  if (dash) {
    return { title: dash[1].trim(), description: dash[2].trim() || null };
  }
  return { title: text, description: null };
}

function createIssue(
  text: string,
  status: IssueStatusCode,
  line: number,
  warnings: string[],
): ExportedIssue {
  let { title, description } = splitTitleDescription(stripDecor(text));

  let priority: PriorityCode = "MEDIUM";
  const labels: string[] = [];
  if (/блокер|blocker/i.test(title)) {
    priority = "HIGH";
    labels.push("блокер");
  }
  if (/\[(?:КЛЮЧЕВАЯ|ВАЖНО|KEY|!)\]/i.test(title)) {
    priority = "HIGH";
  }
  let finalStatus = status;
  if (/\bотложено\b|\bотложить\b|deferred/i.test(title)) {
    finalStatus = "BACKLOG";
  }

  if (title.length > 200) {
    warnings.push(`строка ${line}: название усечено до 200 символов`);
    title = title.slice(0, 200).trim();
  }
  if (description && description.length > 5000) {
    warnings.push(`строка ${line}: описание усечено до 5000 символов`);
    description = description.slice(0, 5000);
  }

  return {
    key: "",
    title,
    description,
    type: "TASK",
    status: finalStatus,
    priority,
    labels,
    estimateMin: null,
    dueDate: null,
    createdAt: null,
    completedAt: null,
    checklist: [],
  };
}

/** Разбирает сырой список в задачи + предупреждения. */
export function convertRawList(text: string): ConvertedList {
  const warnings: string[] = [];
  const issues: ExportedIssue[] = [];
  let status: IssueStatusCode = "BACKLOG";
  let current: ExportedIssue | null = null;
  // Текущая задача создана заголовком «Задача N.M:» — её строки без маркеров
  // становятся пунктами чек-листа, а не новыми задачами.
  let inTaskBlock = false;
  // Последняя непустая строка была заголовком колонки — следующая проза
  // без маркеров описывает колонку, а не задачу.
  let afterSection = false;
  let skippedProse = 0;

  const lines = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (line === "") {
      // Пустая строка внутри блока «Задача N.M:» не разрывает чек-лист.
      if (!inTaskBlock) current = null;
      continue;
    }

    const stripped = stripDecor(line);

    if (isSectionLine(stripped)) {
      const detected = matchStatus(stripped);
      if (detected) {
        status = detected;
      } else {
        warnings.push(`строка ${i + 1}: у колонки «${stripped}» неизвестный статус — задачи получат «${status}»`);
      }
      current = null;
      inTaskBlock = false;
      afterSection = true;
      continue;
    }

    // Заголовок задачи: «Задача 1.1: Сбор и подготовка контента».
    const taskHeader = TASK_HEADER.exec(stripped);
    if (taskHeader) {
      current = createIssue(taskHeader[1].trim() || stripped, status, i + 1, warnings);
      issues.push(current);
      inTaskBlock = true;
      afterSection = false;
      continue;
    }

    const bullet = BULLET.exec(lines[i]);
    const indent = bullet ? bullet[1].replace(/\t/g, "  ").length : 0;
    const rest = (bullet ? bullet[2] : stripped).trim();
    const nested = indent >= 2;

    const checkbox = CHECKBOX.exec(rest);
    if (checkbox && current) {
      current.checklist.push({ text: checkbox[2].trim(), done: checkbox[1] !== " " });
      continue;
    }

    // Вложенный буллет без чек-бокса под текущей задачей — пункт чек-листа.
    if (nested && current && !checkbox) {
      current.checklist.push({ text: rest, done: false });
      continue;
    }

    if (checkbox && !current) {
      current = createIssue(checkbox[2].trim(), status, i + 1, warnings);
      issues.push(current);
      inTaskBlock = true;
      afterSection = false;
      continue;
    }

    // Проза сразу после заголовка колонки («Здесь собираются все исходные
    // данные…») — описание колонки, не задача.
    if (afterSection && !bullet && !current && /[.!?…]$/.test(stripped)) {
      skippedProse += 1;
      continue;
    }

    if (bullet || !current) {
      current = createIssue(rest, status, i + 1, warnings);
      issues.push(current);
      inTaskBlock = false;
      afterSection = false;
      continue;
    }

    // Строка без маркера внутри блока «Задача N.M:» — пункт чек-листа.
    if (inTaskBlock) {
      current.checklist.push({ text: rest, done: false });
      continue;
    }

    // Строка без маркера после задачи — продолжение её описания.
    current.description = current.description ? `${current.description}\n${rest}` : rest;
  }

  if (skippedProse > 0) {
    warnings.push(`Пропущено строк-описаний колонок: ${skippedProse} (не являются задачами)`);
  }
  if (issues.length === 0) {
    warnings.push("Не удалось распознать ни одной задачи");
  }
  if (issues.length > IMPORT_LIMIT) {
    warnings.push(`Распознано ${issues.length} задач — импортируются первые ${IMPORT_LIMIT}`);
    issues.length = IMPORT_LIMIT;
  }
  return { issues, warnings };
}

/** Сериализует задачи в выбранный формат импорта через штатные экспортеры. */
export function serializeConverted(issues: ExportedIssue[], format: ExportFormat): string {
  const meta: ExportMeta = {
    version: EXPORT_META_VERSION,
    exportedAt: new Date().toISOString(),
    project: null,
  };
  if (format === "json") return toJsonExport(issues, meta);
  if (format === "md") return toMarkdownExport(issues, meta);
  return toCsvExport(issues);
}
