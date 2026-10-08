import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { POSITION_STEP, type IssueStatusCode } from "@/lib/constants";
import {
  EXPORT_META_VERSION,
  IMPORT_LIMIT,
  parseImport,
  toCsvExport,
  toJsonExport,
  toMarkdownExport,
  type ExportFormat,
  type ExportedIssue,
  type ExportMeta,
  type ImportMode,
  type ParseError,
} from "@/lib/import-export";
import { connectLabels, getIssueDtoByKey, type IssueDto } from "./issues";

/** MIME-типы файлов выгрузки (SPEC 6.6). */
export const EXPORT_CONTENT_TYPES: Record<ExportFormat, string> = {
  json: "application/json; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  csv: "text/csv; charset=utf-8",
};

export type ExportFile = { filename: string; contentType: string; content: string };

export type ImportReport = {
  /** Сколько задач распознано в файле (валидных строк). */
  parsed: number;
  /** Сколько создано (0 при предпросмотре). */
  created: number;
  /** Сколько пропущено как уже существующие (режим skip). */
  skipped: number;
  /** Ошибки разбора по номерам строк (SPEC 6.6). */
  errors: ParseError[];
  /** Первые 10 строк разбора для предпросмотра (SPEC 7.2.5). */
  preview: { key: string; title: string; status: string }[];
};

function toExportedIssue(issue: IssueDto): ExportedIssue {
  return {
    key: issue.key,
    title: issue.title,
    description: issue.description,
    type: issue.type,
    status: issue.status,
    priority: issue.priority,
    labels: issue.labels.map((label) => label.name),
    estimateMin: issue.estimateMin,
    dueDate: issue.dueDate,
    createdAt: issue.createdAt,
    completedAt: issue.completedAt,
    checklist: issue.checklist.map((item) => ({ text: item.text, done: item.done })),
  };
}

/** Все задачи проекта (или все задачи инсталляции) в формате выгрузки. */
export async function collectExportIssues(projectId: string | null): Promise<ExportedIssue[]> {
  const issues = await prisma.issue.findMany({
    where: projectId ? { projectId } : {},
    orderBy: [{ projectId: "asc" }, { number: "asc" }],
    select: {
      key: true,
      title: true,
      description: true,
      type: true,
      status: true,
      priority: true,
      estimateMin: true,
      dueDate: true,
      createdAt: true,
      completedAt: true,
      labels: { select: { name: true }, orderBy: { name: "asc" } },
      checklist: { select: { text: true, done: true }, orderBy: { position: "asc" } },
    },
  });

  return issues.map((issue) => ({
    key: issue.key,
    title: issue.title,
    description: issue.description,
    type: issue.type,
    status: issue.status,
    priority: issue.priority,
    labels: issue.labels.map((label) => label.name),
    estimateMin: issue.estimateMin,
    dueDate: issue.dueDate ? issue.dueDate.toISOString() : null,
    createdAt: issue.createdAt.toISOString(),
    completedAt: issue.completedAt ? issue.completedAt.toISOString() : null,
    checklist: issue.checklist.map((item) => ({ text: item.text, done: item.done })),
  }));
}

async function buildFile(
  issues: ExportedIssue[],
  meta: ExportMeta,
  format: ExportFormat,
  scope: string,
): Promise<ExportFile> {
  const content =
    format === "json" ? toJsonExport(issues, meta) : format === "md" ? toMarkdownExport(issues, meta) : toCsvExport(issues);
  const stamp = meta.exportedAt.slice(0, 10);
  return {
    filename: `tasktreker-${scope}-${stamp}.${format}`,
    contentType: EXPORT_CONTENT_TYPES[format],
    content,
  };
}

/**
 * Выгрузка файла (SPEC 6.6, 7.2.5): проект — в любом формате,
 * все данные инсталляции — только в JSON (бэкап, SPEC 7.1.10),
 * одна задача — `issueKey`.
 */
export async function buildExportFile(options: {
  format: ExportFormat;
  projectKey?: string;
  issueKey?: string;
}): Promise<ExportFile> {
  const project = options.projectKey
    ? await prisma.project.findUnique({ where: { key: options.projectKey.toUpperCase() } })
    : null;
  if (options.projectKey && !project) throw AppError.notFound(`Проект ${options.projectKey.toUpperCase()}`);

  if (options.issueKey) {
    const issue = await getIssueDtoByKey(options.issueKey.toUpperCase());
    const meta: ExportMeta = {
      version: EXPORT_META_VERSION,
      exportedAt: new Date().toISOString(),
      project: issue.projectKey,
    };
    return buildFile([toExportedIssue(issue)], meta, options.format, issue.key);
  }

  if (!project && options.format !== "json") {
    throw AppError.validation("Без проекта доступен только формат JSON", {
      format: "Укажите проект или формат json",
    });
  }

  const issues = await collectExportIssues(project?.id ?? null);
  const meta: ExportMeta = {
    version: EXPORT_META_VERSION,
    exportedAt: new Date().toISOString(),
    project: project?.key ?? null,
  };
  return buildFile(issues, meta, options.format, project?.key ?? "all");
}

/**
 * Импорт файла (SPEC 6.6, 7.2.5): разбор → предпросмотр (`dryRun`) или
 * создание задач одной транзакцией. Режим `skip` пропускает задачи с уже
 * существующим ключом (в проекте и внутри файла), `duplicate` создаёт всё.
 *
 * Номер задачи сохраняется, если он свободен в проекте, — тогда ключ
 * совпадает с исходным (round-trip в чистую инсталляцию без потерь).
 */
export async function importIssues(options: {
  projectKey: string;
  format: ExportFormat;
  content: string;
  mode: ImportMode;
  dryRun: boolean;
}): Promise<ImportReport> {
  const { issues: rows, errors } = parseImport(options.content, options.format);
  if (rows.length > IMPORT_LIMIT) {
    throw AppError.validation(`За один импорт можно перенести не более ${IMPORT_LIMIT} задач`, {
      file: `В файле ${rows.length} задач — разбейте выгрузку на части`,
    });
  }

  const project = await prisma.project.findUnique({ where: { key: options.projectKey.toUpperCase() } });
  if (!project) throw AppError.notFound(`Проект ${options.projectKey.toUpperCase()}`);
  if (project.archived) {
    throw new AppError("PROJECT_ARCHIVED", `Проект ${project.key} в архиве — импорт недоступен`);
  }

  const existing = await prisma.issue.findMany({
    where: { projectId: project.id },
    select: { key: true, number: true },
  });
  const existingKeys = new Set(existing.map((issue) => issue.key.toUpperCase()));
  const usedNumbers = new Set(existing.map((issue) => issue.number));
  const seenKeys = new Set<string>();

  let skipped = 0;
  let nextNumber = (usedNumbers.size > 0 ? Math.max(...usedNumbers) : 0) + 1;
  const toCreate: { row: ExportedIssue; number: number }[] = [];

  for (const row of rows) {
    const upperKey = row.key.toUpperCase();
    if (options.mode === "skip" && row.key !== "" && (existingKeys.has(upperKey) || seenKeys.has(upperKey))) {
      skipped += 1;
      continue;
    }
    if (row.key !== "") seenKeys.add(upperKey);

    const preferred = /-(\d+)$/.exec(upperKey)?.[1];
    const preferredNumber = preferred ? Number(preferred) : null;
    let number = preferredNumber !== null && preferredNumber > 0 && !usedNumbers.has(preferredNumber)
      ? preferredNumber
      : null;
    if (number === null) {
      while (usedNumbers.has(nextNumber)) nextNumber += 1;
      number = nextNumber;
    }
    usedNumbers.add(number);
    toCreate.push({ row, number });
  }

  const preview = rows.slice(0, 10).map((row) => ({ key: row.key, title: row.title, status: row.status }));
  if (options.dryRun) {
    return { parsed: rows.length, created: 0, skipped, errors, preview };
  }

  let created = 0;
  if (toCreate.length > 0) {
    try {
      await prisma.$transaction(
        async (tx) => {
          const grouped = await tx.issue.groupBy({
            by: ["status"],
            where: { projectId: project.id },
            _max: { position: true },
          });
          const positions = new Map<IssueStatusCode, number>(
            grouped.map((entry) => [entry.status, entry._max.position ?? 0]),
          );

          for (const { row, number } of toCreate) {
            const position = (positions.get(row.status) ?? 0) + POSITION_STEP;
            positions.set(row.status, position);

            await tx.issue.create({
              data: {
                key: `${project.key}-${number}`,
                number,
                projectId: project.id,
                title: row.title,
                description: row.description,
                type: row.type,
                status: row.status,
                priority: row.priority,
                position,
                estimateMin: row.estimateMin,
                dueDate: row.dueDate ? new Date(row.dueDate) : null,
                completedAt: row.completedAt ? new Date(row.completedAt) : null,
                // Дата создания переносится как есть: иначе отчёт по дням
                // после переезда покажет дату импорта (SPEC 6.6, round-trip).
                ...(row.createdAt ? { createdAt: new Date(row.createdAt) } : {}),
                labels: await connectLabels(tx, row.labels),
                checklist: {
                  create: row.checklist.map((item, index) => ({
                    text: item.text,
                    done: item.done,
                    position: index * POSITION_STEP,
                  })),
                },
              },
            });
            created += 1;
          }
        },
        { maxWait: 10_000, timeout: 30_000 },
      );
    } catch (e) {
      // Транзакция откатилась — в базе ничего не появилось.
      throw AppError.validation(
        `Импорт прерван, изменения отменены: ${e instanceof Error ? e.message : "неизвестная ошибка"}`,
      );
    }
  }

  return { parsed: rows.length, created, skipped, errors, preview };
}
