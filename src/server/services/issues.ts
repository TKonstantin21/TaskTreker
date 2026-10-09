import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { colorForLabel, normalizeLabelList } from "@/lib/labels";
import { canTransition, PRIORITY_WEIGHT, POSITION_STEP, type IssueStatusCode } from "@/lib/constants";
import { computePosition } from "@/lib/position";
import { assertSprintEditable } from "@/lib/sprints";
import {
  createIssueSchema,
  updateIssueSchema,
  issueFilterSchema,
  type CreateIssueInput,
  type IssueFilter,
  type UpdateIssueInput,
  zodFields,
} from "@/lib/validation";

/** Общий набор связей для выдачи задачи наружу (SPEC 6.2). */
export const ISSUE_INCLUDE = {
  project: { select: { id: true, key: true, name: true, color: true, archived: true } },
  labels: { select: { id: true, name: true, color: true }, orderBy: { name: "asc" } },
  checklist: {
    select: { id: true, text: true, done: true, position: true },
    orderBy: { position: "asc" },
  },
  sprint: { select: { id: true, name: true, closedAt: true } },
  // Затраченное время — сумма TimeEntry (SPEC 7.3.2, критерий №2).
  timeEntries: { select: { minutes: true, startedAt: true, endedAt: true } },
  _count: { select: { comments: true, linksFrom: true, linksTo: true } },
} satisfies Prisma.IssueInclude;

export type IssueRecord = Prisma.IssueGetPayload<{ include: typeof ISSUE_INCLUDE }>;

export type IssueDto = {
  id: string;
  key: string;
  projectId: string;
  projectKey: string;
  projectName: string;
  number: number;
  title: string;
  description: string | null;
  type: IssueRecord["type"];
  status: IssueRecord["status"];
  priority: IssueRecord["priority"];
  position: number;
  estimateMin: number | null;
  /** Сумма TimeEntry.minutes (SPEC 7.3.2). */
  spentMin: number;
  dueDate: string | null;
  startedAt: string | null;
  completedAt: string | null;
  sprintId: string | null;
  sprintName: string | null;
  /** Закрыт ли спринт задачи: закрытый спринт — read-only (SPEC 7.3.1). */
  sprintClosed: boolean;
  /** Активный (незавершённый) таймер по задаче, если он идёт. */
  activeTimerStartedAt: string | null;
  labels: { id: string; name: string; color: string }[];
  checklist: { id: string; text: string; done: boolean }[];
  commentCount: number;
  linkCount: number;
  createdAt: string;
  updatedAt: string;
};

/** Суммы и активный таймер из связанных TimeEntry. */
function timeSummary(entries: { minutes: number; startedAt: Date; endedAt: Date | null }[]) {
  let spentMin = 0;
  let activeTimerStartedAt: Date | null = null;
  for (const entry of entries) {
    spentMin += entry.minutes;
    if (!entry.endedAt && (!activeTimerStartedAt || entry.startedAt < activeTimerStartedAt)) {
      activeTimerStartedAt = entry.startedAt;
    }
  }
  return { spentMin, activeTimerStartedAt };
}

export function toIssueDto(issue: IssueRecord): IssueDto {
  const { spentMin, activeTimerStartedAt } = timeSummary(issue.timeEntries);
  return {
    id: issue.id,
    key: issue.key,
    projectId: issue.projectId,
    projectKey: issue.project.key,
    projectName: issue.project.name,
    number: issue.number,
    title: issue.title,
    description: issue.description,
    type: issue.type,
    status: issue.status,
    priority: issue.priority,
    position: issue.position,
    estimateMin: issue.estimateMin,
    spentMin,
    dueDate: issue.dueDate ? issue.dueDate.toISOString() : null,
    startedAt: issue.startedAt ? issue.startedAt.toISOString() : null,
    completedAt: issue.completedAt ? issue.completedAt.toISOString() : null,
    sprintId: issue.sprint?.id ?? null,
    sprintName: issue.sprint?.name ?? null,
    sprintClosed: issue.sprint?.closedAt != null,
    activeTimerStartedAt: activeTimerStartedAt ? activeTimerStartedAt.toISOString() : null,
    labels: issue.labels.map((label) => ({ id: label.id, name: label.name, color: label.color })),
    checklist: issue.checklist.map((item) => ({ id: item.id, text: item.text, done: item.done })),
    commentCount: issue._count.comments,
    linkCount: issue._count.linksFrom + issue._count.linksTo,
    createdAt: issue.createdAt.toISOString(),
    updatedAt: issue.updatedAt.toISOString(),
  };
}

function parseOrThrow<T>(result: { success: true; data: T } | { success: false; error: import("zod").ZodError }, message: string): T {
  if (!result.success) {
    throw AppError.validation(result.error.issues[0]?.message ?? message, zodFields(result.error));
  }
  return result.data;
}

/** Следующий номер задачи внутри проекта. Вызывается внутри транзакции. */
async function allocateNumber(tx: Prisma.TransactionClient, projectId: string): Promise<number> {
  const last = await tx.issue.findFirst({
    where: { projectId },
    orderBy: { number: "desc" },
    select: { number: true },
  });
  return (last?.number ?? 0) + 1;
}

/** Позиция в конце колонки статуса. */
async function positionAtEnd(
  tx: Prisma.TransactionClient,
  projectId: string,
  status: IssueStatusCode,
): Promise<number> {
  const last = await tx.issue.findFirst({
    where: { projectId, status },
    orderBy: { position: "desc" },
    select: { position: true },
  });
  return (last?.position ?? 0) + POSITION_STEP;
}

/**
 * Создаёт метки, которых ещё нет, и возвращает список connect-условий.
 * Вызывается внутри транзакции (создание задачи, импорт — SPEC 6.6).
 */
export async function connectLabels(
  tx: Prisma.TransactionClient,
  names: string[],
): Promise<Prisma.LabelCreateNestedManyWithoutIssuesInput> {
  const unique = normalizeLabelList(names);
  if (unique.length === 0) return { create: [] };

  const existing = await tx.label.findMany({ where: { name: { in: unique } }, select: { name: true } });
  const existingNames = new Set(existing.map((label) => label.name));
  const missing = unique.filter((name) => !existingNames.has(name));

  if (missing.length > 0) {
    // SQLite не поддерживает skipDuplicates, но конфликт уже отсечён выше:
    // existing содержит все метки, которые были в базе на момент запроса.
    await tx.label.createMany({
      data: missing.map((name) => ({ name, color: colorForLabel(name) })),
    });
  }

  return { connect: unique.map((name) => ({ name })) };
}

export async function createIssue(input: CreateIssueInput): Promise<IssueDto> {
  const data = parseOrThrow(createIssueSchema.safeParse(input), "Некорректные данные задачи");

  const project = await prisma.project.findUnique({ where: { id: data.projectId } });
  if (!project) throw AppError.notFound("Проект");
  if (project.archived) {
    throw new AppError("PROJECT_ARCHIVED", `Проект ${project.key} в архиве — задачи не создаются`);
  }

  const status = data.status ?? "BACKLOG";

  const created = await prisma.$transaction(async (tx) => {
    const number = await allocateNumber(tx, project.id);
    const position = await positionAtEnd(tx, project.id, status);
    const labels = await connectLabels(tx, data.labels ?? []);

    return tx.issue.create({
      data: {
        projectId: project.id,
        number,
        key: `${project.key}-${number}`,
        title: data.title,
        description: data.description ?? null,
        type: data.type,
        status,
        priority: data.priority,
        position,
        estimateMin: data.estimateMin ?? null,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        startedAt: status === "IN_PROGRESS" ? new Date() : null,
        completedAt: status === "DONE" ? new Date() : null,
        labels,
        checklist: data.checklist?.length
          ? { create: data.checklist.map((item, index) => ({ text: item.text, done: item.done, position: index })) }
          : undefined,
      },
      include: ISSUE_INCLUDE,
    });
  });

  return toIssueDto(created);
}

export async function getIssueByKey(key: string): Promise<IssueRecord> {
  const issue = await prisma.issue.findUnique({
    where: { key: key.trim().toUpperCase() },
    include: ISSUE_INCLUDE,
  });
  if (!issue) throw AppError.notFound(`Задача ${key.toUpperCase()}`);
  return issue;
}

export async function getIssueDtoByKey(key: string): Promise<IssueDto> {
  return toIssueDto(await getIssueByKey(key));
}

/** Проверка перехода статуса + служебные даты. */
function statusSideEffects(from: IssueStatusCode, to: IssueStatusCode, now: Date) {
  const patch: Prisma.IssueUpdateInput = {};
  if (!canTransition(from, to)) throw AppError.transition(from, to);

  if (to === "IN_PROGRESS") patch.startedAt = now;
  if (to === "DONE" || to === "CANCELED") patch.completedAt = now;
  // Выход из терминального статуса — переоткрытие, время закрытия сбрасывается.
  if (from === "DONE" || from === "CANCELED") {
    patch.completedAt = null;
    patch.startedAt = null;
  }
  return patch;
}

export async function updateIssueByKey(key: string, patch: UpdateIssueInput): Promise<IssueDto> {
  const data = parseOrThrow(updateIssueSchema.safeParse(patch), "Некорректные данные задачи");
  const issue = await getIssueByKey(key);
  // Закрытый спринт read-only (SPEC 7.3.1, критерий №1).
  assertSprintEditable(issue.sprint);
  const now = new Date();

  const updateData: Prisma.IssueUpdateInput = {};

  if (data.title !== undefined) updateData.title = data.title;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.type !== undefined) updateData.type = data.type;
  if (data.priority !== undefined) updateData.priority = data.priority;
  if (data.estimateMin !== undefined) updateData.estimateMin = data.estimateMin;
  if (data.dueDate !== undefined) {
    updateData.dueDate = data.dueDate ? new Date(data.dueDate) : null;
  }
  if (data.status !== undefined && data.status !== issue.status) {
    Object.assign(updateData, statusSideEffects(issue.status, data.status, now));
    updateData.status = data.status;
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (data.labels !== undefined) {
      updateData.labels = await connectLabels(tx, data.labels);
    }

    if (data.checklist !== undefined) {
      // Чеклист переписывается целиком: проще и предсказуемее, чем diff по id.
      await tx.checklistItem.deleteMany({ where: { issueId: issue.id } });
      if (data.checklist.length > 0) {
        await tx.checklistItem.createMany({
          data: data.checklist.map((item, index) => ({
            issueId: issue.id,
            text: item.text,
            done: item.done,
            position: item.position ?? index,
          })),
        });
      }
    }

    return tx.issue.update({ where: { id: issue.id }, data: updateData, include: ISSUE_INCLUDE });
  });

  return toIssueDto(updated);
}

/** Перенос карточки: статус + позиция. Основной путь для drag & drop. */
export async function moveIssue(key: string, status: IssueStatusCode, position: number): Promise<IssueDto> {
  const issue = await getIssueByKey(key);
  assertSprintEditable(issue.sprint);
  const now = new Date();

  if (!canTransition(issue.status, status)) throw AppError.transition(issue.status, status);

  const updated = await prisma.issue.update({
    where: { id: issue.id },
    data: {
      status,
      position,
      ...statusSideEffects(issue.status, status, now),
    },
    include: ISSUE_INCLUDE,
  });

  return toIssueDto(updated);
}

/**
 * Пересчёт позиций в колонке: после многократных вставок «в середину»
 * значения могут слипнуться из-за точности float64.
 */
export async function normalizeColumnPositions(projectId: string, status: IssueStatusCode): Promise<void> {
  const issues = await prisma.issue.findMany({
    where: { projectId, status },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    select: { id: true },
  });

  await prisma.$transaction(
    issues.map((issue, index) =>
      prisma.issue.update({ where: { id: issue.id }, data: { position: (index + 1) * POSITION_STEP } }),
    ),
  );
}

/** Вычисляет позицию для вставки между двумя соседями с учётом нормализации. */
export async function positionForDrop(
  projectId: string,
  status: IssueStatusCode,
  beforeId: string | null,
  afterId: string | null,
  movingIssueId?: string,
): Promise<number> {
  const column = await prisma.issue.findMany({
    where: { projectId, status, ...(movingIssueId ? { id: { not: movingIssueId } } : {}) },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    select: { id: true, position: true },
  });

  const indexOf = (id: string | null) => (id ? column.findIndex((issue) => issue.id === id) : -1);

  let prev: number | null;
  let next: number | null;

  const afterIndex = indexOf(afterId);
  const beforeIndex = indexOf(beforeId);

  if (afterIndex >= 0) {
    next = column[afterIndex]?.position ?? null;
    prev = afterIndex > 0 ? (column[afterIndex - 1]?.position ?? null) : null;
  } else if (beforeIndex >= 0) {
    prev = column[beforeIndex]?.position ?? null;
    next = beforeIndex < column.length - 1 ? (column[beforeIndex + 1]?.position ?? null) : null;
  } else {
    prev = column.length > 0 ? (column[column.length - 1]?.position ?? null) : null;
    next = null;
  }

  const position = computePosition(prev, next, POSITION_STEP);
  if (position !== null) return position;

  // Слиплись соседи — нормализуем колонку и считаем заново.
  await normalizeColumnPositions(projectId, status);
  const fresh = await prisma.issue.findMany({
    where: { projectId, status, ...(movingIssueId ? { id: { not: movingIssueId } } : {}) },
    orderBy: { position: "asc" },
    select: { id: true, position: true },
  });

  const freshAfter = afterId ? fresh.findIndex((issue) => issue.id === afterId) : -1;
  if (freshAfter >= 0) {
    const prevPos = freshAfter > 0 ? (fresh[freshAfter - 1]?.position ?? null) : null;
    const nextPos = fresh[freshAfter]?.position ?? null;
    const computed = computePosition(prevPos, nextPos, POSITION_STEP);
    if (computed !== null) return computed;
  }

  return (fresh.length > 0 ? (fresh[fresh.length - 1]?.position ?? 0) : 0) + POSITION_STEP;
}

export async function deleteIssueByKey(key: string): Promise<void> {
  const issue = await getIssueByKey(key);
  assertSprintEditable(issue.sprint);
  await prisma.issue.delete({ where: { id: issue.id } });
}

export async function bulkUpdateIssues(
  keys: string[],
  patch: UpdateIssueInput,
): Promise<{ updated: number }> {
  const data = parseOrThrow(updateIssueSchema.safeParse(patch), "Некорректные данные задачи");

  const result = await prisma.$transaction(async (tx) => {
    const issues = await tx.issue.findMany({
      where: { key: { in: keys.map((k) => k.toUpperCase()) } },
      include: { sprint: { select: { closedAt: true } } },
    });

    let updated = 0;
    for (const issue of issues) {
      // Задачи закрытого спринта не редактируются без переоткрытия —
      // в массовом обновлении они просто пропускаются (SPEC 7.3.1).
      if (issue.sprint?.closedAt) continue;
      const updateData: Prisma.IssueUpdateInput = {};
      if (data.status !== undefined && data.status !== issue.status) {
        if (!canTransition(issue.status, data.status)) continue;
        Object.assign(updateData, statusSideEffects(issue.status, data.status, new Date()));
        updateData.status = data.status;
      }
      if (data.priority !== undefined) updateData.priority = data.priority;
      if (data.type !== undefined) updateData.type = data.type;
      if (data.dueDate !== undefined) {
        updateData.dueDate = data.dueDate ? new Date(data.dueDate) : null;
      }
      if (data.labels !== undefined) {
        updateData.labels = await connectLabels(tx, data.labels);
      }
      if (Object.keys(updateData).length === 0) continue;

      await tx.issue.update({ where: { id: issue.id }, data: updateData });
      updated += 1;
    }

    return { updated };
  });

  return result;
}

/** Фильтр -> where. Служит и доске, и списку, и поиску. */
export function buildIssueWhere(filter: IssueFilter): Prisma.IssueWhereInput {
  const where: Prisma.IssueWhereInput = {};
  const and: Prisma.IssueWhereInput[] = [];

  if (filter.projectId) where.projectId = filter.projectId;
  if (filter.statuses?.length) where.status = { in: filter.statuses };
  if (filter.priorities?.length) where.priority = { in: filter.priorities };
  if (filter.types?.length) where.type = { in: filter.types };

  if (filter.labels?.length) {
    if (filter.labelMode === "all") {
      for (const name of filter.labels) {
        and.push({ labels: { some: { name } } });
      }
    } else {
      where.labels = { some: { name: { in: filter.labels } } };
    }
  }

  if (filter.search) {
    const search = filter.search;
    where.OR = [
      { key: { contains: search } },
      { title: { contains: search } },
      { description: { contains: search } },
    ];
  }

  if (filter.due) {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const weekAhead = new Date(startOfToday);
    weekAhead.setDate(weekAhead.getDate() + 7);

    switch (filter.due) {
      case "overdue":
        and.push({ dueDate: { lt: startOfToday } });
        break;
      case "today":
        and.push({ dueDate: { gte: startOfToday, lte: endOfToday } });
        break;
      case "week":
        and.push({ dueDate: { gte: startOfToday, lte: weekAhead } });
        break;
      case "none":
        where.dueDate = null;
        break;
    }
  }

  if (filter.sprint) {
    if (filter.sprint === "empty") {
      where.sprintId = null;
    } else {
      where.sprintId = filter.sprint;
    }
  }

  if (and.length > 0) where.AND = and;
  return where;
}

/**
 * Порядок сортировки.
 *
 * SQLite хранит enum как TEXT, поэтому сортировка по приоритету в базе дала бы
 * алфавитный порядок (HIGH, LOW, LOWEST, MEDIUM, URGENT). Приоритет и дедлайн
 * досчитываем в памяти — объём выборки ограничен фильтром лимитом.
 */
function sortIssuesForFilter(issues: IssueRecord[], sort: IssueFilter["sort"]): IssueRecord[] {
  const items = [...issues];

  switch (sort) {
    case "priority":
      return items.sort(
        (a, b) =>
          PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority] ||
          a.position - b.position,
      );
    case "dueDate":
      return items.sort((a, b) => {
        if (a.dueDate === null && b.dueDate === null) return a.position - b.position;
        if (a.dueDate === null) return 1;
        if (b.dueDate === null) return -1;
        return a.dueDate.getTime() - b.dueDate.getTime();
      });
    case "updatedAt":
      return items.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    case "createdAt":
      return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    case "key":
      return items.sort((a, b) => a.number - b.number);
    case "manual":
    default:
      return items.sort(
        (a, b) => a.position - b.position || a.createdAt.getTime() - b.createdAt.getTime(),
      );
  }
}

export type IssueQueryResult = {
  issues: IssueDto[];
  total: number;
  hasMore: boolean;
};

export async function listIssues(input: unknown): Promise<IssueQueryResult> {
  const filter = parseOrThrow(issueFilterSchema.safeParse(input ?? {}), "Некорректные фильтры");
  const where = buildIssueWhere(filter);

  const [total, records] = await Promise.all([
    prisma.issue.count({ where }),
    prisma.issue.findMany({
      where,
      include: ISSUE_INCLUDE,
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      take: filter.limit + 1,
      ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
    }),
  ]);

  const hasMore = records.length > filter.limit;
  const page = hasMore ? records.slice(0, filter.limit) : records;

  return {
    issues: sortIssuesForFilter(page, filter.sort).map(toIssueDto),
    total,
    hasMore,
  };
}

/** Быстрый поиск для строки поиска в шапке (SPEC 7.1.7). */
export async function searchIssues(query: string, limit = 20): Promise<IssueDto[]> {
  const trimmed = query.trim();
  if (trimmed.length === 0) return [];

  const records = await prisma.issue.findMany({
    where: {
      OR: [
        { key: { contains: trimmed.toUpperCase() } },
        { title: { contains: trimmed } },
        { description: { contains: trimmed } },
      ],
    },
    include: ISSUE_INCLUDE,
    orderBy: { updatedAt: "desc" },
    take: limit,
  });

  return records.map(toIssueDto);
}

/** Все задачи проекта — для экспорта (SPEC 7.2.5). */
export async function listAllProjectIssues(projectId: string): Promise<IssueDto[]> {
  const records = await prisma.issue.findMany({
    where: { projectId },
    include: ISSUE_INCLUDE,
    orderBy: [{ number: "asc" }],
  });
  return records.map(toIssueDto);
}

export type ProjectStats = {
  byStatus: Record<string, number>;
  byType: Record<string, number>;
  byPriority: Record<string, number>;
};

/** Счётчики для шапки проекта и дашборда. */
export async function getProjectStats(projectId: string): Promise<ProjectStats> {
  const grouped = await prisma.issue.groupBy({
    by: ["status", "type", "priority"],
    where: { projectId },
    _count: { _all: true },
  });

  const stats: ProjectStats = { byStatus: {}, byType: {}, byPriority: {} };
  for (const row of grouped) {
    const count = row._count._all;
    stats.byStatus[row.status] = (stats.byStatus[row.status] ?? 0) + count;
    stats.byType[row.type] = (stats.byType[row.type] ?? 0) + count;
    stats.byPriority[row.priority] = (stats.byPriority[row.priority] ?? 0) + count;
  }
  return stats;
}