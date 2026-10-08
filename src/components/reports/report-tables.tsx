import Link from "next/link";
import { formatDate, formatMinutes, plural } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives";
import { STATUS_META, type IssueStatusCode } from "@/lib/constants";
import type { StuckRow, TopSpentRow } from "@/lib/reports";

const TH =
  "border-b border-border px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";
const TD = "px-3 py-2";

/** Топ-10 задач по затраченному времени (SPEC 7.3.3). */
export function TopSpentTable({ rows }: { rows: TopSpentRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Нет записей времени за период — запустите таймер или добавьте трудозатраты вручную.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className={TH}>Задача</th>
            <th className={TH}>Название</th>
            <th className={`${TH} text-right`}>Факт</th>
            <th className={`${TH} text-right`}>Оценка</th>
            <th className={`${TH} text-right`}>Закрыта</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b border-border/60 last:border-0 hover:bg-surface-2">
              <td className={TD}>
                <Link
                  href={`/tasks/${row.key}`}
                  className="font-mono text-xs font-medium text-accent hover:underline"
                >
                  {row.key}
                </Link>
              </td>
              <td className={`${TD} max-w-56`}>
                <span className="block truncate" title={row.title}>
                  {row.title}
                </span>
              </td>
              <td className={`${TD} text-right tabular-nums`}>
                {formatMinutes(row.spentMin)}
              </td>
              <td className={`${TD} text-right tabular-nums text-muted-foreground`}>
                {row.estimateMin === null ? "—" : formatMinutes(row.estimateMin)}
              </td>
              <td className={`${TD} text-right tabular-nums text-muted-foreground`}>
                {formatDate(row.completedAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** «Застрявшие» задачи: в статусе «В работе» дольше порога stuckDays (SPEC 7.3.3). */
export function StuckTable({ rows }: { rows: StuckRow[] }) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Застрявших задач нет — все в работе обновляются вовремя.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th className={TH}>Задача</th>
            <th className={TH}>Название</th>
            <th className={TH}>Статус</th>
            <th className={`${TH} text-right`}>Дней</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const title = STATUS_META[row.status as IssueStatusCode]?.title ?? row.status;
            return (
              <tr
                key={row.key}
                className="border-b border-border/60 last:border-0 hover:bg-surface-2"
              >
                <td className={TD}>
                  <Link
                    href={`/tasks/${row.key}`}
                    className="font-mono text-xs font-medium text-accent hover:underline"
                  >
                    {row.key}
                  </Link>
                </td>
                <td className={`${TD} max-w-56`}>
                  <span className="block truncate" title={row.title}>
                    {row.title}
                  </span>
                </td>
                <td className={TD}>
                  <Badge>{title}</Badge>
                </td>
                <td className={`${TD} text-right font-medium tabular-nums text-danger`}>
                  {row.days} {plural(row.days, "день", "дня", "дней")}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
