import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  emptyReport,
  fillDailyBuckets,
  REPORT_STUCK_DAYS_DEFAULT,
  type ReportSummary,
} from "@/lib/reports";
import { reportQuerySchema, type ReportQuery } from "@/lib/validation";

/**
 * Отчёты и дашборд (SPEC 7.3.3): все метрики считаются агрегатами в SQL,
 * не загрузкой таблиц в память (критерий №3 — < 500 мс на 10 000 задач).
 */

function parseQuery(input: unknown): Required<Pick<ReportQuery, "stuckDays">> & ReportQuery {
  const parsed = reportQuerySchema.safeParse(input ?? {});
  if (!parsed.success) {
    throw AppError.validation(parsed.error.issues[0]?.message ?? "Некорректные параметры отчёта");
  }
  return parsed.data;
}

function defaultRange() {
  const now = new Date();
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const from = new Date(to);
  from.setDate(from.getDate() - 29);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(from), to: iso(to) };
}

const DAY_MS = 86_400_000;

/** Сводный отчёт за период (SPEC 7.3.3). */
export async function getReportSummary(input: unknown): Promise<ReportSummary> {
  const query = parseQuery(input);
  const range = defaultRange();
  const from = query.from || range.from;
  const to = query.to || range.to;

  const fromMs = new Date(`${from}T00:00:00`).getTime();
  const toMs = new Date(`${to}T23:59:59.999`).getTime();
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
    throw AppError.validation("Некорректный период отчёта", { from: "Некорректная дата", to: "Некорректная дата" });
  }
  if (toMs < fromMs) {
    throw AppError.validation("Дата окончания раньше даты начала", { to: "Проверьте период" });
  }

  let project: { id: string; key: string } | null = null;
  if (query.project) {
    project = await prisma.project.findUnique({
      where: { key: query.project.toUpperCase() },
      select: { id: true, key: true },
    });
    if (!project) throw AppError.notFound(`Проект ${query.project.toUpperCase()}`);
  }

  const projectFilter = project ? { issue: { projectId: project.id } } : {};
  const issueWhere = project ? { projectId: project.id } : {};
  const completedWindow = { gte: new Date(fromMs), lte: new Date(toMs) };

  const report = emptyReport(from, to, project?.key ?? null);
  report.stuckDays = query.stuckDays ?? REPORT_STUCK_DAYS_DEFAULT;

  // 1. Завершённые задачи по дням — groupBy по дате completedAt.
  const completed = await prisma.issue.groupBy({
    by: ["completedAt"],
    where: { ...issueWhere, completedAt: completedWindow },
    _count: { _all: true },
  });
  const byDay = new Map<string, number>();
  for (const row of completed) {
    if (!row.completedAt) continue;
    const day = row.completedAt.toISOString().slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + row._count._all);
  }
  report.completedByDay = fillDailyBuckets(
    from,
    to,
    [...byDay.entries()].map(([day, count]) => ({ day, count })),
  );

  // 2. Доли по статусам и типам — два groupBy, по меткам — промежуточная таблица.
  const [byStatus, byType, byLabelCount] = await Promise.all([
    prisma.issue.groupBy({
      by: ["status"],
      where: issueWhere,
      _count: { _all: true },
    }),
    prisma.issue.groupBy({
      by: ["type"],
      where: issueWhere,
      _count: { _all: true },
    }),
    // Связь задача↔метка: SQLite решаем через raw-запрос одним проходом.
    prisma.$queryRaw<{ name: string; count: bigint }[]>`
      SELECT l.name AS name, COUNT(*) AS count
      FROM Label l
      JOIN "_IssueLabels" il ON il.B = l.id
      JOIN Issue i ON i.id = il.A
      ${project ? Prisma.raw(`WHERE i.projectId = '${project.id}'`) : Prisma.empty}
      GROUP BY l.name
      ORDER BY count DESC
      LIMIT 20
    `,
  ]);

  const statusTitle: Record<string, string> = {
    BACKLOG: "Бэклог",
    TODO: "К выполнению",
    IN_PROGRESS: "В работе",
    IN_REVIEW: "На проверке",
    DONE: "Готово",
    CANCELED: "Отменено",
  };
  const typeTitle: Record<string, string> = {
    TASK: "Задача",
    FEATURE: "Функция",
    BUG: "Ошибка",
    CHORE: "Хозяйственная",
  };

  report.byStatus = byStatus.map((row) => ({
    key: row.status,
    title: statusTitle[row.status] ?? row.status,
    count: row._count._all,
  }));
  report.byType = byType.map((row) => ({
    key: row.type,
    title: typeTitle[row.type] ?? row.type,
    count: row._count._all,
  }));
  report.byLabel = byLabelCount.map((row) => ({
    key: row.name,
    title: row.name,
    count: Number(row.count),
  }));

  // 3. Время и оценки — агрегаты по TimeEntry и Estimate.
  const [spentAgg, estimateAgg] = await Promise.all([
    prisma.timeEntry.aggregate({
      where: { issue: { ...(project ? { projectId: project.id } : {}) } },
      _sum: { minutes: true },
    }),
    prisma.issue.aggregate({
      where: { ...issueWhere, estimateMin: { not: null } },
      _sum: { estimateMin: true },
    }),
  ]);
  report.totalSpentMin = spentAgg._sum.minutes ?? 0;
  report.totalEstimateMin = estimateAgg._sum.estimateMin ?? 0;
  // Отклонение считается только по задачам, где есть и оценка, и факт.
  const deviation = await prisma.$queryRaw<{ diff: bigint }[]>`
    SELECT COALESCE(SUM(t.total), 0) AS diff FROM (
      SELECT SUM(te.minutes) AS total
      FROM TimeEntry te
      JOIN Issue i ON i.id = te.issueId
      WHERE i.estimateMin IS NOT NULL
      ${project ? Prisma.raw(`AND i.projectId = '${project.id}'`) : Prisma.empty}
      GROUP BY i.id
    ) t
  `;
  const spentByEstimated = Number(deviation[0]?.diff ?? 0);
  const estimateSumForThose = await prisma.$queryRaw<{ total: bigint }[]>`
    SELECT COALESCE(SUM(i.estimateMin), 0) AS total
    FROM Issue i
    WHERE i.estimateMin IS NOT NULL AND i.id IN (
      SELECT DISTINCT te.issueId FROM TimeEntry te
    )
    ${project ? Prisma.raw(`AND i.projectId = '${project.id}'`) : Prisma.empty}
  `;
  report.deviationMin = spentByEstimated - Number(estimateSumForThose[0]?.total ?? 0);

  // 4. Топ-10 задач по затраченному времени.
  const topGroups = await prisma.timeEntry.groupBy({
    by: ["issueId"],
    where: projectFilter,
    _sum: { minutes: true },
    orderBy: { _sum: { minutes: "desc" } },
    take: 10,
  });
  if (topGroups.length > 0) {
    const issues = await prisma.issue.findMany({
      where: { id: { in: topGroups.map((row) => row.issueId) } },
      select: { id: true, key: true, title: true, estimateMin: true, completedAt: true },
    });
    const byId = new Map(issues.map((issue) => [issue.id, issue]));
    report.topSpent = topGroups
      .filter((row) => byId.has(row.issueId))
      .map((row) => {
        const issue = byId.get(row.issueId)!;
        return {
          key: issue.key,
          title: issue.title,
          spentMin: row._sum.minutes ?? 0,
          estimateMin: issue.estimateMin,
          completedAt: issue.completedAt ? issue.completedAt.toISOString() : null,
        };
      });
  }

  // 5. Застрявшие: IN_PROGRESS без обновления дольше порога.
  const stuckBefore = new Date(Date.now() - report.stuckDays * DAY_MS);
  const stuck = await prisma.issue.findMany({
    where: {
      ...issueWhere,
      status: "IN_PROGRESS",
      OR: [{ startedAt: { lt: stuckBefore } }, { startedAt: null, updatedAt: { lt: stuckBefore } }],
    },
    select: { key: true, title: true, status: true, startedAt: true, updatedAt: true },
    orderBy: [{ startedAt: "asc" }, { updatedAt: "asc" }],
    take: 50,
  });
  const now = Date.now();
  report.stuck = stuck.map((issue) => ({
    key: issue.key,
    title: issue.title,
    status: issue.status,
    days: Math.max(
      1,
      Math.floor((now - (issue.startedAt ?? issue.updatedAt).getTime()) / DAY_MS),
    ),
  }));

  return report;
}
