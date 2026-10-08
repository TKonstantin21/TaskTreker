import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

/**
 * Фильтры отчёта (SPEC 7.3.3): обычный GET-форму без JS — значения
 * уходят в query и читаются серверным компонентом страницы /reports.
 */
export function ReportFilters({
  projects,
  values,
}: {
  projects: { key: string; name: string }[];
  values: { project: string; from: string; to: string; stuckDays: string };
}) {
  return (
    <form method="get" className="rounded-xl border border-border bg-surface p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Проект" htmlFor="report-project">
          <select
            id="report-project"
            name="project"
            defaultValue={values.project}
            className="h-9 w-full rounded-md border border-border bg-surface px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="">Все проекты</option>
            {projects.map((project) => (
              <option key={project.key} value={project.key}>
                {project.key} · {project.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="С" htmlFor="report-from">
          <Input id="report-from" type="date" name="from" defaultValue={values.from} />
        </Field>

        <Field label="По" htmlFor="report-to">
          <Input id="report-to" type="date" name="to" defaultValue={values.to} />
        </Field>

        <Field
          label="Застрявшие, дней"
          htmlFor="report-stuck-days"
          hint="Порог для таблицы «Застрявшие»"
        >
          <Input
            id="report-stuck-days"
            type="number"
            name="stuckDays"
            min={1}
            max={365}
            step={1}
            defaultValue={values.stuckDays}
          />
        </Field>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary">
          Применить
        </Button>
        <Link
          href="/reports"
          className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm hover:bg-surface-2"
        >
          Сбросить
        </Link>
        <span className="text-xs text-muted-foreground">
          Пустые даты — последние 30 дней
        </span>
      </div>
    </form>
  );
}
