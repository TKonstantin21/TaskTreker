import { AppError } from "./errors";

/**
 * Логика спринтов (SPEC 7.3.1): жизненный цикл, правила закрытия и
 * read-only режим закрытого спринта. Только чистые функции — проверяются юнит-тестами.
 */

export type SprintState = "planned" | "active" | "closed";

export type SprintLike = {
  startedAt?: Date | string | null;
  closedAt: Date | string | null;
};

/** Статус спринта: закрыт > активен (стартован) > запланирован. */
export function sprintState(sprint: SprintLike): SprintState {
  if (sprint.closedAt) return "closed";
  if (sprint.startedAt) return "active";
  return "planned";
}

export function isSprintClosed(sprint: SprintLike): boolean {
  return sprintState(sprint) === "closed";
}

/** Что делать с незакрытыми задачами при закрытии спринта (SPEC 7.3.1). */
export const CLOSE_DECISIONS = ["NEXT_SPRINT", "BACKLOG", "KEEP"] as const;
export type CloseDecision = (typeof CLOSE_DECISIONS)[number];

export const CLOSE_DECISION_TITLES: Record<CloseDecision, string> = {
  NEXT_SPRINT: "Перенести в следующий спринт",
  BACKLOG: "Отправить в бэклог",
  KEEP: "Оставить в этом спринте",
};

/**
 * Критерий приёмки 7.3 №1: спринт не закрывается без решения по незакрытым задачам.
 * `openIssueCount` — задачи не в терминальных статусах.
 */
export function validateSprintClose(
  openIssueCount: number,
  decision: CloseDecision | null | undefined,
): CloseDecision {
  if (openIssueCount === 0) return decision ?? "KEEP";
  if (!decision || !(CLOSE_DECISIONS as readonly string[]).includes(decision)) {
    throw AppError.validation(
      `В спринте ${openIssueCount} незакрытых задач — выберите, что с ними делать`,
      { decision: "Выбор обязателен" },
    );
  }
  return decision;
}

/**
 * Закрытый спринт read-only: задачи не редактируются без явного переоткрытия
 * (критерий приёмки 7.3 №1).
 */
export function assertSprintEditable(sprint: SprintLike | null | undefined): void {
  if (sprint && isSprintClosed(sprint)) {
    throw AppError.conflict("Спринт закрыт — переоткройте его, чтобы редактировать задачи");
  }
}

/** Один активный спринт на проект (SPEC 7.3.1). */
export function validateActiveSprint(projectsActiveSprintId: string | null, sprintId: string): void {
  if (projectsActiveSprintId && projectsActiveSprintId !== sprintId) {
    throw AppError.conflict("В проекте уже есть активный спринт — закройте его перед стартом нового");
  }
}

// ---------- meta: startSnapshot / closeStats (JSON-строка в Sprint.meta) ----------

export type SprintMeta = {
  /** Состав спринта на момент старта: id задач. */
  startSnapshot?: string[];
  /** Итоговая статистика на момент закрытия. */
  closeStats?: {
    total: number;
    done: number;
    open: number;
    spentMin: number;
  };
};

export function parseSprintMeta(meta: string | null | undefined): SprintMeta {
  if (!meta) return {};
  try {
    const parsed: unknown = JSON.parse(meta);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as SprintMeta;
  } catch {
    // Битый meta не должен ронять доску — считаем, что снапшота нет.
  }
  return {};
}

export function serializeSprintMeta(meta: SprintMeta): string {
  return JSON.stringify(meta);
}
