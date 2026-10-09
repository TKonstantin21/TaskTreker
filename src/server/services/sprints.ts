import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  assertSprintEditable,
  parseSprintMeta,
  serializeSprintMeta,
  sprintState,
  validateActiveSprint,
  validateSprintClose,
  type CloseDecision,
  type SprintMeta,
  type SprintState,
} from "@/lib/sprints";
import {
  createSprintSchema,
  updateSprintSchema,
  closeSprintSchema,
  zodFields,
  type CloseSprintInput,
  type CreateSprintInput,
  type UpdateSprintInput,
} from "@/lib/validation";
import { getCurrentUser } from "./current-user";

const TERMINAL = ["DONE", "CANCELED"] as const;

export type SprintDto = {
  id: string;
  projectId: string;
  projectKey: string;
  name: string;
  goal: string | null;
  startsAt: string;
  endsAt: string;
  startedAt: string | null;
  closedAt: string | null;
  state: SprintState;
  issueCount: number;
  openCount: number;
  doneCount: number;
  spentMin: number;
  createdAt: string;
};

function parseOrThrow<T>(
  result: { success: true; data: T } | { success: false; error: import("zod").ZodError },
  message: string,
): T {
  if (!result.success) {
    throw AppError.validation(result.error.issues[0]?.message ?? message, zodFields(result.error));
  }
  return result.data;
}

type SprintRecord = Prisma.SprintGetPayload<{ include: typeof SPRINT_INCLUDE }>;

export const SPRINT_INCLUDE = {
  project: { select: { key: true } },
  issues: { select: { status: true, timeEntries: { select: { minutes: true } } } },
} satisfies Prisma.SprintInclude;

function toSprintDto(sprint: SprintRecord): SprintDto {
  const openCount = sprint.issues.filter(
    (issue) => !TERMINAL.includes(issue.status as (typeof TERMINAL)[number]),
  ).length;
  return {
    id: sprint.id,
    projectId: sprint.projectId,
    projectKey: sprint.project.key,
    name: sprint.name,
    goal: sprint.goal,
    startsAt: sprint.startsAt.toISOString(),
    endsAt: sprint.endsAt.toISOString(),
    startedAt: sprint.startedAt ? sprint.startedAt.toISOString() : null,
    closedAt: sprint.closedAt ? sprint.closedAt.toISOString() : null,
    state: sprintState(sprint),
    issueCount: sprint.issues.length,
    openCount,
    doneCount: sprint.issues.length - openCount,
    spentMin: sprint.issues.reduce(
      (sum, issue) => sum + issue.timeEntries.reduce((s, entry) => s + entry.minutes, 0),
      0,
    ),
    createdAt: sprint.createdAt.toISOString(),
  };
}

/** Спринты проекта: активный первым, дальше по дате начала. */
export async function listSprints(projectId: string): Promise<SprintDto[]> {
  const sprints = await prisma.sprint.findMany({
    where: { projectId },
    include: SPRINT_INCLUDE,
    orderBy: [{ startsAt: "asc" }],
  });
  return sprints.map(toSprintDto);
}

export async function getSprintById(id: string): Promise<SprintDto> {
  const sprint = await prisma.sprint.findUnique({ where: { id }, include: SPRINT_INCLUDE });
  if (!sprint) throw AppError.notFound("Спринт");
  return toSprintDto(sprint);
}

/** Активный спринт проекта (стартован и не закрыт) или null. */
export async function getActiveSprint(projectId: string) {
  const sprint = await prisma.sprint.findFirst({
    where: { projectId, startedAt: { not: null }, closedAt: null },
    include: SPRINT_INCLUDE,
  });
  return sprint ? toSprintDto(sprint) : null;
}

export async function createSprint(input: CreateSprintInput): Promise<SprintDto> {
  const data = parseOrThrow(createSprintSchema.safeParse(input), "Некорректные данные спринта");

  const project = await prisma.project.findUnique({ where: { id: data.projectId } });
  if (!project) throw AppError.notFound("Проект");
  if (project.archived) {
    throw new AppError("PROJECT_ARCHIVED", `Проект ${project.key} в архиве — спринты не создаются`);
  }
  await getCurrentUser();

  const sprint = await prisma.sprint.create({
    data: {
      projectId: data.projectId,
      name: data.name,
      goal: data.goal ?? null,
      startsAt: new Date(data.startsAt),
      endsAt: new Date(data.endsAt),
    },
    include: SPRINT_INCLUDE,
  });
  return toSprintDto(sprint);
}

export async function updateSprint(id: string, input: UpdateSprintInput): Promise<SprintDto> {
  const data = parseOrThrow(updateSprintSchema.safeParse(input), "Некорректные данные спринта");
  const existing = await prisma.sprint.findUnique({ where: { id } });
  if (!existing) throw AppError.notFound("Спринт");
  if (existing.closedAt) {
    throw AppError.conflict("Спринт закрыт — переоткройте его перед изменением");
  }

  const sprint = await prisma.sprint.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.goal !== undefined ? { goal: data.goal } : {}),
      ...(data.startsAt !== undefined ? { startsAt: new Date(data.startsAt) } : {}),
      ...(data.endsAt !== undefined ? { endsAt: new Date(data.endsAt) } : {}),
    },
    include: SPRINT_INCLUDE,
  });
  return toSprintDto(sprint);
}

/**
 * Старт спринта: фиксирует состав (startSnapshot в meta).
 * Один активный спринт на проект (SPEC 7.3.1).
 */
export async function startSprint(id: string): Promise<SprintDto> {
  const sprint = await prisma.sprint.findUnique({ where: { id } });
  if (!sprint) throw AppError.notFound("Спринт");
  if (sprint.closedAt) throw AppError.conflict("Спринт уже закрыт");
  if (sprint.startedAt) return getSprintById(id);

  const active = await prisma.sprint.findFirst({
    where: { projectId: sprint.projectId, startedAt: { not: null }, closedAt: null },
    select: { id: true },
  });
  validateActiveSprint(active?.id ?? null, id);

  const issueIds = await prisma.issue.findMany({
    where: { sprintId: id },
    select: { id: true, key: true },
  });
  const meta: SprintMeta = {
    ...parseSprintMeta(sprint.meta),
    startSnapshot: issueIds.map((issue) => issue.id),
  };

  await prisma.sprint.update({
    where: { id },
    data: { startedAt: new Date(), meta: serializeSprintMeta(meta) },
  });
  return getSprintById(id);
}

/**
 * Закрытие спринта (SPEC 7.3.1, критерий №1): без решения по незакрытым
 * задачам — ошибка; применяется решение, пишется итоговая статистика.
 */
export async function closeSprint(id: string, input: CloseSprintInput): Promise<SprintDto> {
  const parsed = parseOrThrow(closeSprintSchema.safeParse(input ?? {}), "Некорректное решение");
  const sprint = await prisma.sprint.findUnique({ where: { id } });
  if (!sprint) throw AppError.notFound("Спринт");
  if (sprint.closedAt) throw AppError.conflict("Спринт уже закрыт");

  const issues = await prisma.issue.findMany({
    where: { sprintId: id },
    select: { id: true, status: true },
  });
  const open = issues.filter((issue) => !TERMINAL.includes(issue.status as (typeof TERMINAL)[number]));

  // Без активного спринта решение не требуется (его и так нечего переносить).
  const decision: CloseDecision = validateSprintClose(open.length, parsed.decision);
  const meta = parseSprintMeta(sprint.meta);

  let spentMin = 0;
  const sums = await prisma.timeEntry.groupBy({
    by: ["issueId"],
    where: { issue: { sprintId: id } },
    _sum: { minutes: true },
  });
  for (const row of sums) spentMin += row._sum.minutes ?? 0;

  await prisma.$transaction(async (tx) => {
    if (open.length > 0) {
      if (decision === "BACKLOG") {
        await tx.issue.updateMany({
          where: { id: { in: open.map((issue) => issue.id) } },
          data: { sprintId: null },
        });
      } else if (decision === "NEXT_SPRINT") {
        // Следующий спринт — ближайший не закрытый спринт проекта после текущего.
        const next = await tx.sprint.findFirst({
          where: {
            projectId: sprint.projectId,
            id: { not: id },
            closedAt: null,
            startsAt: { gt: sprint.startsAt },
          },
          orderBy: { startsAt: "asc" },
          select: { id: true },
        });
        if (!next) {
          throw AppError.conflict("Следующего спринта нет — выберите «В бэклог» или «Оставить»");
        }
        await tx.issue.updateMany({
          where: { id: { in: open.map((issue) => issue.id) } },
          data: { sprintId: next.id },
        });
      }
      // KEEP — незакрытые задачи остаются в спринте (read-only до переоткрытия).
    }

    await tx.sprint.update({
      where: { id },
      data: {
        closedAt: new Date(),
        meta: serializeSprintMeta({
          ...meta,
          closeStats: { total: issues.length, done: issues.length - open.length, open: open.length, spentMin },
        }),
      },
    });
  });

  return getSprintById(id);
}

/** Переоткрытие — явное действие с подтверждением в UI (SPEC 7.3.1). */
export async function reopenSprint(id: string): Promise<SprintDto> {
  const sprint = await prisma.sprint.findUnique({ where: { id } });
  if (!sprint) throw AppError.notFound("Спринт");
  if (!sprint.closedAt) return getSprintById(id);

  const reopened = await prisma.sprint.update({
    where: { id },
    data: { closedAt: null },
    include: SPRINT_INCLUDE,
  });
  return toSprintDto(reopened);
}

export async function deleteSprint(id: string): Promise<void> {
  const sprint = await prisma.sprint.findUnique({ where: { id } });
  if (!sprint) throw AppError.notFound("Спринт");
  await prisma.sprint.delete({ where: { id } });
}

/**
 * Добавление/удаление задачи в спринт (перетаскиванием или кнопкой).
 * Задачи закрытого спринта не трогаем (SPEC 7.3.1).
 */
export async function setIssueSprint(issueKey: string, sprintId: string | null): Promise<void> {
  const issue = await prisma.issue.findUnique({
    where: { key: issueKey.trim().toUpperCase() },
    include: { sprint: { select: { closedAt: true } } },
  });
  if (!issue) throw AppError.notFound(`Задача ${issueKey.toUpperCase()}`);
  assertSprintEditable(issue.sprint);

  if (sprintId) {
    const sprint = await prisma.sprint.findUnique({ where: { id: sprintId } });
    if (!sprint) throw AppError.notFound("Спринт");
    if (sprint.closedAt) throw AppError.conflict("Спринт закрыт — задачи в него не добавляются");
    if (sprint.projectId !== issue.projectId) {
      throw AppError.validation("Спринт принадлежит другому проекту");
    }
  }

  await prisma.issue.update({ where: { id: issue.id }, data: { sprintId } });
}

export async function addIssuesToSprint(
  issueKeys: string[],
  sprintId: string | null,
): Promise<{ updated: number }> {
  if (issueKeys.length === 0) return { updated: 0 };
  let targetSprint = null;
  if (sprintId) {
    targetSprint = await prisma.sprint.findUnique({ where: { id: sprintId } });
    if (!targetSprint) throw AppError.notFound("Спринт");
    if (targetSprint.closedAt) throw AppError.conflict("Спринт закрыт — задачи в него не добавляются");
  }

  const keys = issueKeys.map((k) => k.trim().toUpperCase());
  const issues = await prisma.issue.findMany({
    where: { key: { in: keys } },
    include: { sprint: { select: { closedAt: true } } },
  });
  if (issues.length === 0) return { updated: 0 };

  if (targetSprint) {
    const projectId = targetSprint.projectId;
    const foreign = issues.find((issue) => issue.projectId !== projectId);
    if (foreign) throw AppError.validation("Спринт принадлежит другому проекту");
  }

  let updated = 0;
  for (const issue of issues) {
    if (issue.sprint?.closedAt) continue;
    await prisma.issue.update({ where: { id: issue.id }, data: { sprintId: sprintId ?? null } });
    updated += 1;
  }
  return { updated };
}
