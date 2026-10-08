import { AlertTriangle, BarChart3, Download } from "lucide-react";
import { listProjects } from "@/server/services/projects";
import { getReportSummary } from "@/server/services/reports";
import { errorMessage } from "@/lib/errors";
import { formatMinutes, plural } from "@/lib/utils";
import { REPORT_STUCK_DAYS_DEFAULT, type ReportSummary } from "@/lib/reports";
import { EmptyState } from "@/components/ui/primitives";
import { ReportFilters } from "@/components/reports/report-filters";
import { CompletedChart } from "@/components/reports/completed-chart";
import { ShareCard } from "@/components/reports/share-bars";
import { StuckTable, TopSpentTable } from "@/components/reports/report-tables";

export const dynamic = "force-dynamic";

export const metadata = { title: "Отчёты" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

/**
 * Отчёты (SPEC 7.3.3): период и проект выбираются обычной GET-формой,
 * метрики считает getReportSummary, ошибки показываются пустым состоянием.
 */
export default async function ReportsPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams;
  const project = first(raw.project);
  const from = first(raw.from);
  const to = first(raw.to);
  const stuckDaysRaw = first(raw.stuckDays);

  const projects = await listProjects({ includeArchived: true });

  let report: ReportSummary | null = null;
  let error: string | null = null;
  const stuckDaysNum = stuckDaysRaw === "" ? undefined : Number(stuckDaysRaw);
  if (
    stuckDaysNum !== undefined &&
    (!Number.isInteger(stuckDaysNum) || stuckDaysNum < 1 || stuckDaysNum > 365)
  ) {
    error = "Порог «застрявших» должен быть целым числом от 1 до 365 дней";
  } else {
    try {
      report = await getReportSummary({
        project: project || undefined,
        from: from || undefined,
        to: to || undefined,
        stuckDays: stuckDaysRaw === "" ? undefined : stuckDaysRaw,
      });
    } catch (e) {
      error = errorMessage(e);
    }
  }

  // Экспорт .md — обычный GET в той же сессии, куки аутентификации уходят сами.
  const exportQuery = new URLSearchParams({ format: "md" });
  const exportProject = report?.projectKey ?? project;
  if (exportProject) exportQuery.set("project", exportProject);
  const exportFrom = report?.from ?? from;
  if (exportFrom) exportQuery.set("from", exportFrom);
  const exportTo = report?.to ?? to;
  if (exportTo) exportQuery.set("to", exportTo);
  exportQuery.set(
    "stuckDays",
    String(report?.stuckDays ?? (stuckDaysRaw || REPORT_STUCK_DAYS_DEFAULT)),
  );

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            <BarChart3 size={18} className="text-muted-foreground" aria-hidden />
            Отчёты
          </h1>
          <p className="text-sm text-muted-foreground">
            Завершённые задачи по дням, доли, время и оценки, «застрявшие» — за период и проект.
          </p>
        </div>
        <a
          href={`/api/v1/reports/summary?${exportQuery.toString()}`}
          className="ml-auto inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border px-3 text-sm hover:bg-surface-2"
        >
          <Download size={14} aria-hidden />
          Экспорт .md
        </a>
      </header>

      <ReportFilters
        projects={projects.map((item) => ({ key: item.key, name: item.name }))}
        values={{
          project,
          from: from || report?.from || "",
          to: to || report?.to || "",
          stuckDays:
            stuckDaysRaw || String(report?.stuckDays ?? REPORT_STUCK_DAYS_DEFAULT),
        }}
      />

      {error ? (
        <EmptyState
          icon={AlertTriangle}
          title="Не удалось построить отчёт"
          description={error}
        />
      ) : report ? (
        <ReportView report={report} />
      ) : null}
    </div>
  );
}

function ReportView({ report }: { report: ReportSummary }) {
  const totalCompleted = report.completedByDay.reduce((sum, row) => sum + row.count, 0);
  const deviation = report.deviationMin;
  const deviationText = `${deviation > 0 ? "+" : deviation < 0 ? "−" : ""}${formatMinutes(Math.abs(deviation))}`;

  return (
    <>
      <Section
        title="Завершённые задачи по дням"
        hint={`${report.from} — ${report.to} · ${report.projectKey ?? "все проекты"} · всего ${totalCompleted} ${plural(totalCompleted, "задача", "задачи", "задач")}`}
      >
        <CompletedChart rows={report.completedByDay} />
      </Section>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <ShareCard title="Доля по статусам" rows={report.byStatus} colorStatuses />
        <ShareCard title="Доля по типам" rows={report.byType} />
        <ShareCard title="Доля по меткам" rows={report.byLabel} />
      </div>

      <Section title="Время и оценки">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            label="Затрачено всего"
            value={formatMinutes(report.totalSpentMin)}
            hint="по записям трудозатрат"
          />
          <Stat
            label="Сумма оценок"
            value={formatMinutes(report.totalEstimateMin)}
            hint="по задачам с оценкой"
          />
          <Stat
            label="Отклонение (факт − оценка)"
            value={deviationText}
            tone={deviation > 0 ? "danger" : deviation < 0 ? "success" : undefined}
            hint={deviation > 0 ? "перерасход" : deviation < 0 ? "экономия" : "оценки совпадают"}
          />
        </div>
      </Section>

      <Section title="Самые затяжные задачи" hint="топ-10 по затраченному времени">
        <TopSpentTable rows={report.topSpent} />
      </Section>

      <Section
        title="Застрявшие задачи"
        hint={`в статусе «В работе» дольше ${report.stuckDays} ${plural(report.stuckDays, "дня", "дней", "дней")}`}
      >
        <StuckTable rows={report.stuck} />
      </Section>
    </>
  );
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </header>
      {children}
    </section>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "danger" | "success";
}) {
  return (
    <div className="rounded-lg border border-border bg-surface-2 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={`mt-1 text-lg font-semibold tabular-nums ${
          tone === "danger" ? "text-danger" : tone === "success" ? "text-success" : ""
        }`}
      >
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
