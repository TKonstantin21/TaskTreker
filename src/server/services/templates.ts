import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { normalizeLabelList } from "@/lib/labels";
import { templateSchema, zodFields, type TemplateInput } from "@/lib/validation";
import { getCurrentUser } from "./current-user";

/** Шаблоны задач (SPEC 7.3.4): системные + пользовательские из задач. */

export type TemplateDto = {
  id: string;
  title: string;
  body: string | null;
  type: "TASK" | "FEATURE" | "BUG" | "CHORE";
  labels: string[];
  isSystem: boolean;
  createdAt: string;
};

function toDto(template: {
  id: string;
  title: string;
  body: string | null;
  type: TemplateDto["type"];
  labels: string;
  isSystem: boolean;
  createdAt: Date;
}): TemplateDto {
  let labels: string[] = [];
  try {
    const parsed: unknown = JSON.parse(template.labels);
    if (Array.isArray(parsed)) labels = parsed.filter((v): v is string => typeof v === "string");
  } catch {
    labels = [];
  }
  return {
    id: template.id,
    title: template.title,
    body: template.body,
    type: template.type,
    labels,
    isSystem: template.isSystem,
    createdAt: template.createdAt.toISOString(),
  };
}

/** Системные шаблоны SPEC 7.3.4; создаются идемпотентно при первом списке. */
const SYSTEM_TEMPLATES: {
  title: string;
  body: string;
  type: TemplateDto["type"];
  labels: string[];
}[] = [
  {
    title: "Баг с приложенным логом",
    body: [
      "# Контекст",
      "",
      "- что ожидалось",
      "- что произошло",
      "",
      "# Шаги воспроизведения",
      "",
      "1. ...",
      "2. ...",
      "",
      "# Лог / скриншот",
      "",
      "```",
      "вставить лог",
      "```",
      "",
      "# Окружение",
      "",
      "- браузер/ОС",
      "- версия приложения",
    ].join("\n"),
    type: "BUG",
    labels: ["bug"],
  },
  {
    title: "Клиентская фича",
    body: [
      "# Задача",
      "",
      "Что делаем и для кого.",
      "",
      "# Критерии приёмки",
      "",
      "- [ ] ...",
      "- [ ] ...",
      "",
      "# Как проверить",
      "",
      "Клиент открывает...",
    ].join("\n"),
    type: "FEATURE",
    labels: ["frontend"],
  },
  {
    title: "Рефакторинг",
    body: [
      "# Что рефакторим",
      "",
      "Модуль/слой.",
      "",
      "# Мотивация",
      "",
      "Почему это нужно.",
      "",
      "# Границы",
      "",
      "Чего не трогаем и как проверяем, что поведение не изменилось.",
    ].join("\n"),
    type: "CHORE",
    labels: ["refactor"],
  },
  {
    title: "Задача по дедлайну",
    body: [
      "# Дедлайн",
      "",
      "@2026-12-31",
      "",
      "# Описание",
      "",
      "Что нужно успеть к сроку и что сдаём в конце.",
    ].join("\n"),
    type: "TASK",
    labels: [],
  },
];

async function ensureSystemTemplates(): Promise<void> {
  for (const def of SYSTEM_TEMPLATES) {
    const existing = await prisma.template.findFirst({
      where: { title: def.title, isSystem: true },
      select: { id: true },
    });
    if (existing) continue;
    await prisma.template.create({
      data: {
        title: def.title,
        body: def.body,
        type: def.type,
        labels: JSON.stringify(def.labels),
        isSystem: true,
      },
    });
  }
}

export async function listTemplates(): Promise<TemplateDto[]> {
  await ensureSystemTemplates();
  const templates = await prisma.template.findMany({ orderBy: [{ isSystem: "desc" }, { createdAt: "asc" }] });
  return templates.map(toDto);
}

export async function createTemplate(input: TemplateInput): Promise<TemplateDto> {
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) {
    throw AppError.validation(parsed.error.issues[0]?.message ?? "Некорректный шаблон", zodFields(parsed.error));
  }
  await getCurrentUser();
  const data = parsed.data;
  const template = await prisma.template.create({
    data: {
      title: data.title,
      body: data.body ?? "",
      type: data.type ?? "TASK",
      labels: JSON.stringify(normalizeLabelList(data.labels ?? [])),
    },
  });
  return toDto(template);
}

/** Сохранение задачи как шаблона (SPEC 7.3.4: «Сохранить как шаблон»). */
export async function createTemplateFromIssue(issueKey: string, title?: string): Promise<TemplateDto> {
  const issue = await prisma.issue.findUnique({
    where: { key: issueKey.trim().toUpperCase() },
    include: { labels: { select: { name: true }, orderBy: { name: "asc" } } },
  });
  if (!issue) throw AppError.notFound(`Задача ${issueKey.toUpperCase()}`);

  return createTemplate({
    title: title?.trim() || issue.title,
    body: issue.description,
    type: issue.type,
    labels: issue.labels.map((label) => label.name),
  });
}

export async function deleteTemplate(id: string): Promise<void> {
  const template = await prisma.template.findUnique({ where: { id } });
  if (!template) throw AppError.notFound("Шаблон");
  if (template.isSystem) throw AppError.conflict("Системный шаблон нельзя удалить");
  await prisma.template.delete({ where: { id } });
}
