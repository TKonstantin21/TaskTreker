import {
  PRIORITY_META,
  STATUS_META,
  TYPE_META,
  type IssueStatusCode,
  type IssueTypeCode,
  type PriorityCode,
} from "./constants";

/** Минимальный контракт задачи для генерации промпта — чтобы функция оставалась чистой и тестируемой без Prisma. */
export type PromptIssue = {
  key: string;
  title: string;
  description: string | null;
  type: IssueTypeCode;
  status: IssueStatusCode;
  priority: PriorityCode;
  estimateMin: number | null;
  dueDate: Date | string | null;
  checklist: { text: string; done: boolean }[];
};

export type PromptProject = {
  key: string;
  name: string;
  repoUrl: string | null;
  stackNotes: string | null;
};

export type BuildPromptOptions = {
  includeProjectContext?: boolean;
  includeChecklist?: boolean;
  includeLinks?: boolean;
};

const DESCRIPTION_PLACEHOLDER = "_(описание не заполнено, задачу нужно уточнить)_";
const MISSING_VALUE = "_не заполнено, укажи в настройках проекта_";

/** Даты в промпте — в ISO-формате без времени. */
export function formatPromptDate(value: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Ссылки, упомянутые в описании задачи. */
export function extractUrls(text: string | null, limit = 10): string[] {
  if (!text) return [];
  const matches = text.match(/https?:\/\/[^\s<>()[\]{}"'`]+/g) ?? [];
  const unique: string[] = [];
  for (const url of matches) {
    const cleaned = url.replace(/[.,;:!?)]+$/, "");
    if (!unique.includes(cleaned)) unique.push(cleaned);
    if (unique.length >= limit) break;
  }
  return unique;
}

/**
 * Сборка промпта для ИИ-агента (SPEC 6.4).
 * Чистая функция: нет БД, нет времени и случайных значений — только переданные данные.
 */
export function buildPrompt(
  issue: PromptIssue,
  project: PromptProject,
  options: BuildPromptOptions = {},
): string {
  const { includeProjectContext = true, includeChecklist = true, includeLinks = true } = options;

  const lines: string[] = [];
  lines.push(`# Задача ${issue.key}: ${issue.title}`);
  lines.push("");

  if (includeProjectContext) {
    lines.push("## Контекст проекта");
    lines.push(`- Проект: ${project.name} (ключ ${project.key})`);
    lines.push(`- Репозиторий: ${project.repoUrl?.trim() || MISSING_VALUE}`);
    lines.push(`- Стек: ${project.stackNotes?.trim() || MISSING_VALUE}`);
    lines.push("- Правила репозитория: см. AGENTS.md — прочитай перед началом");
    lines.push("");
  }

  lines.push("## Параметры задачи");
  lines.push(`- Тип: ${TYPE_META[issue.type].title} (${issue.type})`);
  lines.push(`- Приоритет: ${PRIORITY_META[issue.priority].title} (${issue.priority})`);
  lines.push(`- Статус: ${STATUS_META[issue.status].title} (${issue.status})`);
  const due = formatPromptDate(issue.dueDate);
  lines.push(`- Дедлайн: ${due ?? "не задан"}`);
  lines.push(`- Оценка: ${issue.estimateMin === null ? "не задана" : `${issue.estimateMin} мин`}`);
  lines.push("");

  lines.push("## Описание");
  const description = issue.description?.trim();
  lines.push(description && description.length > 0 ? description : DESCRIPTION_PLACEHOLDER);
  lines.push("");

  if (includeChecklist) {
    lines.push("## Критерии приёмки");
    if (issue.checklist.length === 0) {
      lines.push("_критерии не заданы — предложи их сам и согласуй_");
    } else {
      for (const item of issue.checklist) {
        lines.push(`- [${item.done ? "x" : " "}] ${item.text}`);
      }
      if (issue.checklist.some((item) => !item.done)) {
        lines.push("");
        lines.push(
          "> Внимание: пункты ниже не выполнены — уточни, нужно ли их учесть.",
        );
      }
    }
    lines.push("");
  }

  lines.push("## Ограничения");
  lines.push("- Не менять публичные сигнатуры без обсуждения");
  lines.push("- Не добавлять новые зависимости без согласования");
  lines.push("- Миграции — только через `prisma migrate`");
  lines.push("");

  if (includeLinks) {
    const urls = extractUrls(issue.description);
    if (urls.length > 0) {
      lines.push("## Ссылки");
      for (const url of urls) lines.push(`- ${url}`);
      lines.push("");
    }
  }

  lines.push("## Формат ответа");
  lines.push("1. Краткий план реализации (3–7 шагов)");
  lines.push("2. Список изменяемых файлов с назначением");
  lines.push("3. Код или итоговый diff");
  lines.push("4. Что осталось сделать / какие есть риски");

  return lines.join("\n");
}

/** Имя файла для выгрузки промпта. */
export function promptFileName(issueKey: string): string {
  return `prompt-${issueKey}.md`;
}