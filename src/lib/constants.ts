export const ISSUE_STATUSES = [
  "BACKLOG",
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "DONE",
  "CANCELED",
] as const;
export type IssueStatusCode = (typeof ISSUE_STATUSES)[number];

export const ISSUE_TYPES = ["TASK", "FEATURE", "BUG", "CHORE"] as const;
export type IssueTypeCode = (typeof ISSUE_TYPES)[number];

export const PRIORITIES = ["URGENT", "HIGH", "MEDIUM", "LOW", "LOWEST"] as const;
export type PriorityCode = (typeof PRIORITIES)[number];

export type StatusMeta = {
  title: string;
  short: string;
  /** Цвет точки-индикатора в колонке доски. */
  dot: string;
  terminal: boolean;
  /** Показывать колонку на доске по умолчанию. */
  onBoard: boolean;
};

export const STATUS_META: Record<IssueStatusCode, StatusMeta> = {
  BACKLOG: { title: "Бэклог", short: "Бэклог", dot: "bg-slate-400", terminal: false, onBoard: true },
  TODO: { title: "К выполнению", short: "К выполнению", dot: "bg-sky-500", terminal: false, onBoard: true },
  IN_PROGRESS: { title: "В работе", short: "В работе", dot: "bg-amber-500", terminal: false, onBoard: true },
  IN_REVIEW: { title: "На проверке", short: "На проверке", dot: "bg-violet-500", terminal: false, onBoard: true },
  DONE: { title: "Готово", short: "Готово", dot: "bg-emerald-500", terminal: true, onBoard: false },
  CANCELED: { title: "Отменено", short: "Отменено", dot: "bg-zinc-400", terminal: true, onBoard: false },
};

export const BOARD_STATUSES = ISSUE_STATUSES.filter((s) => STATUS_META[s].onBoard);

export const TYPE_META: Record<IssueTypeCode, { title: string; icon: string; accent: string }> = {
  TASK: { title: "Задача", icon: "check-square", accent: "text-slate-500" },
  FEATURE: { title: "Фича", icon: "sparkles", accent: "text-violet-500" },
  BUG: { title: "Баг", icon: "bug", accent: "text-rose-500" },
  CHORE: { title: "Регламентная", icon: "wrench", accent: "text-teal-500" },
};

export const PRIORITY_META: Record<
  PriorityCode,
  { title: string; weight: number; bar: string; text: string }
> = {
  URGENT: { title: "Срочно", weight: 0, bar: "bg-rose-500", text: "text-rose-600 dark:text-rose-400" },
  HIGH: { title: "Высокий", weight: 1, bar: "bg-orange-500", text: "text-orange-600 dark:text-orange-400" },
  MEDIUM: { title: "Средний", weight: 2, bar: "bg-amber-500", text: "text-amber-600 dark:text-amber-400" },
  LOW: { title: "Низкий", weight: 3, bar: "bg-sky-500", text: "text-sky-600 dark:text-sky-400" },
  LOWEST: { title: "Минимальный", weight: 4, bar: "bg-slate-400", text: "text-slate-500 dark:text-slate-400" },
};

export const PRIORITY_WEIGHT: Record<PriorityCode, number> = {
  URGENT: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
  LOWEST: 4,
};

export const PROJECT_COLORS = [
  "#6366f1",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6",
  "#f97316",
  "#64748b",
] as const;

export const DEFAULT_LABEL_COLOR = "#64748b";

/** Правила переходов статусов (SPEC 5.2). */
export function isTerminalStatus(status: IssueStatusCode): boolean {
  return STATUS_META[status].terminal;
}

export function canTransition(from: IssueStatusCode, to: IssueStatusCode): boolean {
  if (from === to) return false;
  // Из терминального статуса — только переоткрытие в бэклог.
  if (isTerminalStatus(from)) return to === "BACKLOG";
  return true;
}

/** Переходы, доступные из статуса — используется в подсказках интерфейса. */
export function nextStatuses(from: IssueStatusCode): IssueStatusCode[] {
  return ISSUE_STATUSES.filter((s) => canTransition(from, s));
}

/** Шаг позиции для дробной сортировки (SPEC 5.5). */
export const POSITION_STEP = 1000;

/** Порог, после которого позиции в колонке нормализуются. */
export const POSITION_NORMALIZE_THRESHOLD = 1000;