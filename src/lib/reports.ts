/**
 * Отчёты и дашборд (SPEC 7.3.3): чистые функции агрегации и сборки
 * Markdown-экспорта отчёта. SQL-агрегаты живут в server/services/reports.ts,
 * здесь — только то, что удобно проверять юнит-тестами.
 */

import { STATUS_META, type IssueStatusCode } from "./constants";

export const REPORT_STUCK_DAYS_DEFAULT = 3;

export type CompletedByDay = { day: string; count: number };
export type ShareRow = { key: string; title: string; count: number };
export type TopSpentRow = {
  key: string;
  title: string;
  spentMin: number;
  estimateMin: number | null;
  completedAt: string | null;
};
export type StuckRow = { key: string; title: string; status: string; days: number };

export type ReportSummary = {
  from: string;
  to: string;
  projectKey: string | null;
  completedByDay: CompletedByDay[];
  byStatus: ShareRow[];
  byType: ShareRow[];
  byLabel: ShareRow[];
  totalSpentMin: number;
  totalEstimateMin: number;
  /** отклонение = факт − оценка (минуты), для задач с оценкой. */
  deviationMin: number;
  topSpent: TopSpentRow[];
  stuck: StuckRow[];
  stuckDays: number;
};

/** Пустой отчёт — используется как заглушка и в тестах. */
export function emptyReport(from: string, to: string, projectKey: string | null = null): ReportSummary {
  return {
    from,
    to,
    projectKey,
    completedByDay: [],
    byStatus: [],
    byType: [],
    byLabel: [],
    totalSpentMin: 0,
    totalEstimateMin: 0,
    deviationMin: 0,
    topSpent: [],
    stuck: [],
    stuckDays: REPORT_STUCK_DAYS_DEFAULT,
  };
}

/**
 * Заполняет пропущенные дни нулями — столбчатая диаграмма не должна
 * «съедать» дни без завершённых задач (SPEC 7.3.3).
 */
export function fillDailyBuckets(
  from: string,
  to: string,
  rows: CompletedByDay[],
): CompletedByDay[] {
  const byDay = new Map(rows.map((row) => [row.day, row.count]));
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return [...rows];

  const out: CompletedByDay[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  // Защита от зацикливания при некорректных данных.
  for (let i = 0; i < 1000 && cursor <= last; i++) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`;
    out.push({ day: key, count: byDay.get(key) ?? 0 });
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

/** Доли в процентах от общего числа (для полос в отчёте). */
export function shares(rows: { count: number }[]): number[] {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  if (total === 0) return rows.map(() => 0);
  return rows.map((row) => Math.round((row.count / total) * 1000) / 10);
}

function mdEscape(value: string): string {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}

function humanMinutes(minutes: number): string {
  // Знак выводится один раз через Math.abs: иначе Math.floor(-50/60) даёт -1,
  // и отклонение «−50 мин» превращалось в «-1 ч -50 мин» (читается как −110).
  const sign = minutes < 0 ? "-" : "";
  const abs = Math.abs(minutes);
  const h = Math.trunc(abs / 60);
  const m = abs % 60;
  if (h === 0) return `${sign}${m} мин`;
  return m === 0 ? `${sign}${h} ч` : `${sign}${h} ч ${m} мин`;
}

/**
 * Экспорт отчёта в Markdown для отчёта клиенту (SPEC 7.3.3, критерий №4):
 * все пять блоков отчёта в едином порядке.
 */
export function buildReportMarkdown(report: ReportSummary): string {
  const lines: string[] = [];
  const project = report.projectKey ? ` · ${report.projectKey}` : "";
  lines.push(`# Отчёт ${report.from} — ${report.to}${project}`);
  lines.push("");

  // 1. Завершённые задачи по дням.
  lines.push("## Завершённые задачи по дням");
  lines.push("");
  if (report.completedByDay.length === 0) {
    lines.push("_За период нет завершённых задач._");
  } else {
    lines.push("| Дата | Завершено |");
    lines.push("|---|---:|");
    for (const row of report.completedByDay) {
      lines.push(`| ${row.day} | ${row.count} |`);
    }
  }
  lines.push("");

  // 2. Доля задач по статусам, типам и меткам.
  lines.push("## Распределение задач");
  lines.push("");
  const shareBlock = (title: string, rows: ShareRow[]) => {
    lines.push(`### ${title}`);
    lines.push("");
    if (rows.length === 0) {
      lines.push("_Нет данных._");
    } else {
      lines.push("| | Задач | Доля |");
      lines.push("|---|---:|---:|");
      const percentages = shares(rows);
      rows.forEach((row, index) => {
        lines.push(`| ${mdEscape(row.title)} | ${row.count} | ${percentages[index]}% |`);
      });
    }
    lines.push("");
  };
  shareBlock("По статусам", report.byStatus);
  shareBlock("По типам", report.byType);
  shareBlock("По меткам", report.byLabel);

  // 3. Суммарное время и отклонение от оценок.
  lines.push("## Время и оценки");
  lines.push("");
  lines.push(`- Затрачено всего: **${humanMinutes(report.totalSpentMin)}**`);
  lines.push(`- Оценка (сумма по задачам с оценкой): **${humanMinutes(report.totalEstimateMin)}**`);
  const sign = report.deviationMin > 0 ? "+" : "";
  lines.push(
    `- Отклонение (факт − оценка): **${sign}${humanMinutes(report.deviationMin)}**`,
  );
  lines.push("");

  // 4. Топ-10 самых затяжных задач.
  lines.push("## Самые затяжные задачи");
  lines.push("");
  if (report.topSpent.length === 0) {
    lines.push("_Нет записей времени._");
  } else {
    lines.push("| Задача | Название | Факт | Оценка | Дата закрытия |");
    lines.push("|---|---|---:|---:|---|");
    for (const row of report.topSpent) {
      lines.push(
        `| ${row.key} | ${mdEscape(row.title)} | ${humanMinutes(row.spentMin)} | ${
          row.estimateMin === null ? "—" : humanMinutes(row.estimateMin)
        } | ${row.completedAt ? row.completedAt.slice(0, 10) : "—"} |`,
      );
    }
  }
  lines.push("");

  // 5. Застрявшие задачи.
  lines.push(`## Застрявшие задачи (в статусе дольше ${report.stuckDays} дн.)`);
  lines.push("");
  if (report.stuck.length === 0) {
    lines.push("_Застрявших задач нет._");
  } else {
    lines.push("| Задача | Название | Статус | Дней |");
    lines.push("|---|---|---|---:|");
    for (const row of report.stuck) {
      const title = (STATUS_META[row.status as IssueStatusCode]?.title) ?? row.status;
      lines.push(`| ${row.key} | ${mdEscape(row.title)} | ${title} | ${row.days} |`);
    }
  }
  lines.push("");

  return lines.join("\n");
}
