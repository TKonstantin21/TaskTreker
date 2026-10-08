import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { timerMinutes, normalizeManualMinutes } from "@/lib/time";
import { timeEntrySchema, zodFields, type TimeEntryInput } from "@/lib/validation";
import { assertSprintEditable } from "@/lib/sprints";

/**
 * Учёт времени (SPEC 7.3.2): одна активная сессия на пользователя,
 * таймер считается по серверному времени (startedAt хранится в БД).
 */

export type TimeEntryDto = {
  id: string;
  issueId: string;
  issueKey: string;
  minutes: number;
  note: string | null;
  startedAt: string;
  endedAt: string | null;
  /** Для активной сессии — длительность с момента старта (сервер now). */
  elapsedMin: number;
};

export type ActiveTimerDto = {
  entryId: string;
  issueId: string;
  issueKey: string;
  issueTitle: string;
  startedAt: string;
  elapsedMin: number;
};

function toEntryDto(
  entry: {
    id: string;
    issueId: string;
    minutes: number;
    note: string | null;
    startedAt: Date;
    endedAt: Date | null;
    issue?: { key: string };
  },
  now = new Date(),
): TimeEntryDto {
  return {
    id: entry.id,
    issueId: entry.issueId,
    issueKey: entry.issue?.key ?? "",
    minutes: entry.minutes,
    note: entry.note,
    startedAt: entry.startedAt.toISOString(),
    endedAt: entry.endedAt ? entry.endedAt.toISOString() : null,
    elapsedMin: timerMinutes(entry, now),
  };
}

/** Активный таймер пользователя (незавершённая запись) или null. */
export async function getActiveTimer(): Promise<ActiveTimerDto | null> {
  const entry = await prisma.timeEntry.findFirst({
    where: { endedAt: null },
    orderBy: { startedAt: "asc" },
    include: { issue: { select: { key: true, title: true } } },
  });
  if (!entry) return null;
  return {
    entryId: entry.id,
    issueId: entry.issueId,
    issueKey: entry.issue.key,
    issueTitle: entry.issue.title,
    startedAt: entry.startedAt.toISOString(),
    elapsedMin: timerMinutes(entry),
  };
}

/** Старт таймера: при активной сессии — конфликт с предложением остановить первую. */
export async function startTimer(issueKey: string): Promise<ActiveTimerDto> {
  const issue = await prisma.issue.findUnique({
    where: { key: issueKey.trim().toUpperCase() },
    include: { sprint: { select: { closedAt: true } } },
  });
  if (!issue) throw AppError.notFound(`Задача ${issueKey.toUpperCase()}`);
  assertSprintEditable(issue.sprint);

  const active = await prisma.timeEntry.findFirst({
    where: { endedAt: null },
    include: { issue: { select: { key: true, title: true } } },
  });
  if (active) {
    throw AppError.conflict(
      `Таймер уже идёт на ${active.issue.key} «${active.issue.title}» — остановите его перед стартом нового`,
    );
  }

  await prisma.timeEntry.create({
    data: { issueId: issue.id, minutes: 0, startedAt: new Date() },
  });
  const timer = await getActiveTimer();
  if (!timer) throw new AppError("INTERNAL", "Таймер не запустился");
  return timer;
}

/** Остановка: активная запись закрывается, длительность фиксируется в минутах. */
export async function stopTimer(): Promise<TimeEntryDto> {
  const entry = await prisma.timeEntry.findFirst({
    where: { endedAt: null },
    orderBy: { startedAt: "asc" },
    include: { issue: { select: { key: true } } },
  });
  if (!entry) throw AppError.notFound("Активный таймер не найден");

  const now = new Date();
  // Минимум 1 минута: осмысленный запуск/стоп не должен теряться в ноль.
  const minutes = Math.max(1, timerMinutes(entry, now));

  const updated = await prisma.timeEntry.update({
    where: { id: entry.id },
    data: { endedAt: now, minutes },
    include: { issue: { select: { key: true } } },
  });
  return toEntryDto(updated, now);
}

/** Ручной ввод времени (SPEC 7.3.2). */
export async function addManualEntry(input: TimeEntryInput): Promise<TimeEntryDto> {
  const parsed = timeEntrySchema.safeParse(input);
  if (!parsed.success) {
    throw AppError.validation(parsed.error.issues[0]?.message ?? "Некорректная запись времени", zodFields(parsed.error));
  }
  const data = parsed.data;

  const issue = await prisma.issue.findUnique({
    where: { key: data.issueKey.trim().toUpperCase() },
    include: { sprint: { select: { closedAt: true } } },
  });
  if (!issue) throw AppError.notFound(`Задача ${data.issueKey.toUpperCase()}`);
  assertSprintEditable(issue.sprint);

  const minutes = normalizeManualMinutes(data.minutes);
  if (minutes < 1) throw AppError.validation("Минимум 1 минута", { minutes: "Минимум 1 минута" });

  const day = data.date ? new Date(data.date) : new Date();
  if (Number.isNaN(day.getTime())) throw AppError.validation("Некорректная дата", { date: "Некорректная дата" });

  const startedAt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0, 0, 0);
  const entry = await prisma.timeEntry.create({
    data: {
      issueId: issue.id,
      minutes,
      note: data.note ?? null,
      startedAt,
      endedAt: new Date(startedAt.getTime() + minutes * 60_000),
    },
    include: { issue: { select: { key: true } } },
  });
  return toEntryDto(entry);
}

export async function listIssueEntries(issueKey: string): Promise<TimeEntryDto[]> {
  const issue = await prisma.issue.findUnique({ where: { key: issueKey.trim().toUpperCase() } });
  if (!issue) throw AppError.notFound(`Задача ${issueKey.toUpperCase()}`);
  const entries = await prisma.timeEntry.findMany({
    where: { issueId: issue.id },
    orderBy: { startedAt: "desc" },
    include: { issue: { select: { key: true } } },
  });
  return entries.map((entry) => toEntryDto(entry));
}

export async function deleteTimeEntry(entryId: string): Promise<void> {
  const entry = await prisma.timeEntry.findUnique({
    where: { id: entryId },
    include: { issue: { select: { sprint: { select: { closedAt: true } } } } },
  });
  if (!entry) throw AppError.notFound("Запись времени");
  assertSprintEditable(entry.issue.sprint);
  await prisma.timeEntry.delete({ where: { id: entryId } });
}
