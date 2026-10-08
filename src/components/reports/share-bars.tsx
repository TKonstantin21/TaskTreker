import { cn } from "@/lib/utils";
import { shares, type ShareRow } from "@/lib/reports";
import { STATUS_META, type IssueStatusCode } from "@/lib/constants";

/**
 * Доли задач (по статусам / типам / меткам): горизонтальные бары на div
 * с процентами (SPEC 7.3.3).
 */
export function ShareCard({
  title,
  rows,
  colorStatuses = false,
}: {
  title: string;
  rows: ShareRow[];
  /** Раскрасить бары по цветам статусов (для блока «По статусам»). */
  colorStatuses?: boolean;
}) {
  const percentages = shares(rows);

  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold">{title}</h2>

      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Нет данных.</p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {rows.map((row, index) => {
            const meta = colorStatuses
              ? STATUS_META[row.key as IssueStatusCode]
              : undefined;
            const percent = percentages[index] ?? 0;
            return (
              <li key={row.key}>
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="min-w-0 truncate" title={row.title}>
                    {row.title}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {row.count} · {percent}%
                  </span>
                </div>
                <div
                  className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2"
                  role="img"
                  aria-label={`${row.title}: ${row.count}, ${percent}%`}
                >
                  <div
                    className={cn("h-full rounded-full", meta?.dot ?? "bg-accent")}
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
