import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { colorForLabel, normalizeLabelList } from "@/lib/labels";
import { advanceRule, instancePlan, type RecurringRuleLike } from "@/lib/recurring";
import { POSITION_STEP } from "@/lib/constants";
import {
  recurringRuleSchema,
  updateRecurringRuleSchema,
  zodFields,
  type RecurringRuleInput,
  type UpdateRecurringRuleInput,
} from "@/lib/validation";
import { getCurrentUser } from "./current-user";

/**
 * Повторяющиеся задачи (SPEC 7.3.5): ленивое создание при открытии доски
 * или по cron; идемпотентность — не более одного экземпляра за период.
 */

export type RecurringRuleDto = {
  id: string;
  projectId: string;
  projectKey: string;
  title: string;
  description: string | null;
  type: "TASK" | "FEATURE" | "BUG" | "CHORE";
  priority: string;
  estimateMin: number | null;
  labels: string[];
  frequency: string;
  interval: number;
  weekdays: number[];
  nextAt: string;
  lastPeriod: string | null;
  active: boolean;
  createdAt: string;
};

function parseList(raw: string): string[] | number[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

type RuleRecord = {
  id: string;
  projectId: string;
  project: { key: string };
  title: string;
  description: string | null;
  type: RecurringRuleDto["type"];
  priority: string;
  estimateMin: number | null;
  labels: string;
  frequency: string;
  interval: number;
  weekdays: string;
  nextAt: Date;
  lastPeriod: string | null;
  active: boolean;
  createdAt: Date;
};

function toDto(rule: RuleRecord): RecurringRuleDto {
  return {
    id: rule.id,
    projectId: rule.projectId,
    projectKey: rule.project.key,
    title: rule.title,
    description: rule.description,
    type: rule.type,
    priority: rule.priority,
    estimateMin: rule.estimateMin,
    labels: parseList(rule.labels) as string[],
    frequency: rule.frequency,
    interval: rule.interval,
    weekdays: parseList(rule.weekdays) as number[],
    nextAt: rule.nextAt.toISOString(),
    lastPeriod: rule.lastPeriod,
    active: rule.active,
    createdAt: rule.createdAt.toISOString(),
  };
}

const RULE_INCLUDE = { project: { select: { key: true } } } as const;

export async function listRecurringRules(projectId?: string): Promise<RecurringRuleDto[]> {
  const rules = await prisma.recurringRule.findMany({
    where: projectId ? { projectId } : {},
    include: RULE_INCLUDE,
    orderBy: { nextAt: "asc" },
  });
  return rules.map(toDto);
}

export async function createRecurringRule(input: RecurringRuleInput): Promise<RecurringRuleDto> {
  const parsed = recurringRuleSchema.safeParse(input);
  if (!parsed.success) {
    throw AppError.validation(parsed.error.issues[0]?.message ?? "Некорректное правило", zodFields(parsed.error));
  }
  const data = parsed.data;

  const project = await prisma.project.findUnique({ where: { id: data.projectId } });
  if (!project) throw AppError.notFound("Проект");
  if (project.archived) {
    throw new AppError("PROJECT_ARCHIVED", `Проект ${project.key} в архиве — правила не создаются`);
  }
  await getCurrentUser();

  const rule = await prisma.recurringRule.create({
    data: {
      projectId: data.projectId,
      title: data.title,
      description: data.description ?? null,
      type: data.type ?? "CHORE",
      priority: data.priority ?? "MEDIUM",
      estimateMin: data.estimateMin ?? null,
      labels: JSON.stringify(normalizeLabelList(data.labels ?? [])),
      frequency: data.frequency,
      interval: data.interval,
      weekdays: JSON.stringify(data.weekdays ?? []),
      nextAt: new Date(data.nextAt),
      active: data.active ?? true,
    },
    include: RULE_INCLUDE,
  });
  return toDto(rule);
}

export async function updateRecurringRule(id: string, input: UpdateRecurringRuleInput): Promise<RecurringRuleDto> {
  const parsed = updateRecurringRuleSchema.safeParse(input);
  if (!parsed.success) {
    throw AppError.validation(parsed.error.issues[0]?.message ?? "Некорректное правило", zodFields(parsed.error));
  }
  const existing = await prisma.recurringRule.findUnique({ where: { id } });
  if (!existing) throw AppError.notFound("Правило");
  const data = parsed.data;

  const rule = await prisma.recurringRule.update({
    where: { id },
    data: {
      ...(data.title !== undefined ? { title: data.title } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.type !== undefined ? { type: data.type } : {}),
      ...(data.priority !== undefined ? { priority: data.priority } : {}),
      ...(data.estimateMin !== undefined ? { estimateMin: data.estimateMin } : {}),
      ...(data.labels !== undefined ? { labels: JSON.stringify(normalizeLabelList(data.labels)) } : {}),
      ...(data.frequency !== undefined ? { frequency: data.frequency } : {}),
      ...(data.interval !== undefined ? { interval: data.interval } : {}),
      ...(data.weekdays !== undefined ? { weekdays: JSON.stringify(data.weekdays) } : {}),
      ...(data.nextAt !== undefined ? { nextAt: new Date(data.nextAt) } : {}),
      ...(data.active !== undefined ? { active: data.active } : {}),
    },
    include: RULE_INCLUDE,
  });
  return toDto(rule);
}

export async function deleteRecurringRule(id: string): Promise<void> {
  const rule = await prisma.recurringRule.findUnique({ where: { id } });
  if (!rule) throw AppError.notFound("Правило");
  await prisma.recurringRule.delete({ where: { id } });
}

/**
 * Создание экземпляров по всем правилам проекта (или всех проектов).
 *
 * Идемпотентность (критерий №5): ключ периента `lastPeriod` пишется в той же
 * транзакции, что и создание задачи; повторный вызов за тот же период — no-op.
 *
 * SPEC 7.3.5: при создании нового экземпляра предыдущий (связанный через
 * `recurringRuleId`) переводится в DONE; `autoCompleted` возвращает ключи
 * предыдущих экземпляров, которые ещё не были DONE (UI показывает предупреждение).
 */
export type SpawnResult = {
  created: string[];
  /** Предыдущие экземпляры, автоматически переведённые в DONE (кроме уже DONE). */
  autoCompleted: string[];
};

export async function spawnDueRecurring(projectId?: string): Promise<SpawnResult> {
  const now = new Date();
  const due = await prisma.recurringRule.findMany({
    where: { active: true, nextAt: { lte: now }, ...(projectId ? { projectId } : {}) },
    include: RULE_INCLUDE,
  });

  const result: SpawnResult = { created: [], autoCompleted: [] };

  for (const rule of due) {
    const plan = instancePlan(rule as unknown as RecurringRuleLike, now);
    if (!plan.create) {
      // Просроченный nextAt за уже созданный период — догоняем расписание.
      if (plan.period === rule.lastPeriod) {
        await prisma.recurringRule.update({
          where: { id: rule.id },
          data: { nextAt: advanceRule(rule as unknown as RecurringRuleLike, plan.occurrence) },
        });
      }
      continue;
    }

    const project = await prisma.project.findUnique({ where: { id: rule.projectId } });
    if (!project || project.archived) continue;

    const labelNames = normalizeLabelList(parseList(rule.labels) as string[]);
    const spawned = await prisma.$transaction(async (tx) => {
      // Гонка двух одновременных запусков: берём правило с условием,
      // что период ещё не создан (атомарная проверка lastPeriod).
      const claim = await tx.recurringRule.updateMany({
        where: { id: rule.id, lastPeriod: rule.lastPeriod },
        data: { lastPeriod: plan.period, nextAt: advanceRule(rule as unknown as RecurringRuleLike, plan.occurrence) },
      });
      if (claim.count === 0) return null;

      // SPEC 7.3.5: предыдущий экземпляр правила переводится в DONE.
      // Если он ещё не DONE — возвращаем ключ, чтобы UI показал предупреждение.
      const previous = await tx.issue.findFirst({
        where: { recurringRuleId: rule.id, status: { notIn: ["DONE", "CANCELED"] } },
        select: { key: true, status: true },
      });
      if (previous) {
        await tx.issue.update({
          where: { key: previous.key },
          data: { status: "DONE", completedAt: new Date() },
        });
      }

      const last = await tx.issue.findFirst({
        where: { projectId: rule.projectId },
        orderBy: { number: "desc" },
        select: { number: true },
      });
      const number = (last?.number ?? 0) + 1;
      const positionLast = await tx.issue.findFirst({
        where: { projectId: rule.projectId, status: "BACKLOG" },
        orderBy: { position: "desc" },
        select: { position: true },
      });

      const labels =
        labelNames.length > 0
          ? {
              connectOrCreate: labelNames.map((name) => ({
                where: { name },
                create: { name, color: colorForLabel(name) },
              })),
            }
          : undefined;

      const issue = await tx.issue.create({
        data: {
          projectId: rule.projectId,
          number,
          key: `${project.key}-${number}`,
          title: rule.title,
          description: rule.description,
          type: rule.type,
          status: "BACKLOG",
          priority: rule.priority,
          position: (positionLast?.position ?? 0) + POSITION_STEP,
          estimateMin: rule.estimateMin,
          recurringRuleId: rule.id,
          labels,
        },
      });
      return { key: issue.key, previousKey: previous?.key ?? null };
    });

    if (spawned) {
      result.created.push(spawned.key);
      if (spawned.previousKey) result.autoCompleted.push(spawned.previousKey);
    }
  }

  return result;
}
