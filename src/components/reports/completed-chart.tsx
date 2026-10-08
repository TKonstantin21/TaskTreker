import { BarChart3 } from "lucide-react";
import { EmptyState } from "@/components/ui/primitives";
import type { CompletedByDay } from "@/lib/reports";

/**
 * Столбчатая диаграмма завершённых задач по дням (SPEC 7.3.3):
 * простой SVG без внешних библиотек — viewBox + rect + подписи осей,
 * ширина 100% и preserveAspectRatio делают её адаптивной.
 */
const VIEW_W = 720;
const VIEW_H = 240;
const PAD = { top: 22, right: 12, bottom: 34, left: 44 };

function shortDay(day: string): string {
  // "2026-10-07" -> "07.10"
  const parts = day.split("-");
  return parts.length === 3 ? `${parts[2]}.${parts[1]}` : day;
}

export function CompletedChart({ rows }: { rows: CompletedByDay[] }) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  if (rows.length === 0 || total === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Нет данных за период"
        description="За выбранный период нет завершённых задач. Расширьте диапазон дат или выберите другой проект."
      />
    );
  }

  const innerW = VIEW_W - PAD.left - PAD.right;
  const innerH = VIEW_H - PAD.top - PAD.bottom;
  const max = Math.max(1, ...rows.map((row) => row.count));
  const baseline = PAD.top + innerH;
  const slot = innerW / rows.length;
  const barW = Math.max(2, Math.min(slot * 0.62, 40));

  // Подписи Y: 0, середина и максимум (без дублей на маленьких значениях).
  const ticks = [...new Set([0, Math.ceil(max / 2), max])];
  // Подписи X: не чаще одной метки на ~9% ширины, последняя — если не слипается.
  const labelEvery = Math.max(1, Math.ceil(rows.length / 8));

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      preserveAspectRatio="xMidYMid meet"
      className="block h-auto w-full text-muted-foreground"
      role="img"
      aria-label={`Завершённые задачи по дням с ${rows[0]?.day} по ${rows[rows.length - 1]?.day}, всего ${total}`}
    >
      {/* Ось Y: сетка и подписи значений. */}
      <text
        x={PAD.left - 8}
        y={PAD.top - 10}
        textAnchor="end"
        fontSize="10"
        fill="currentColor"
      >
        задач
      </text>
      {ticks.map((tick) => {
        const y = baseline - (tick / max) * innerH;
        return (
          <g key={tick}>
            <line
              x1={PAD.left}
              x2={VIEW_W - PAD.right}
              y1={y}
              y2={y}
              stroke="currentColor"
              strokeOpacity={tick === 0 ? 0.7 : 0.25}
            />
            <text
              x={PAD.left - 8}
              y={y}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize="10"
              fill="currentColor"
            >
              {tick}
            </text>
          </g>
        );
      })}

      {/* Столбцы и подписи оси X (даты). */}
      {rows.map((row, index) => {
        const height = (row.count / max) * innerH;
        const x = PAD.left + index * slot + (slot - barW) / 2;
        const distanceFromLast = (rows.length - 1) % labelEvery;
        const showLabel =
          index % labelEvery === 0 ||
          (index === rows.length - 1 &&
            rows.length > labelEvery &&
            distanceFromLast >= Math.ceil(labelEvery / 2));
        return (
          <g key={row.day}>
            <rect
              x={x}
              y={baseline - height}
              width={barW}
              height={height}
              rx={2}
              fill="var(--accent)"
            >
              <title>{`${row.day}: ${row.count}`}</title>
            </rect>
            {showLabel ? (
              <text
                x={x + barW / 2}
                y={baseline + 14}
                textAnchor="middle"
                fontSize="10"
                fill="currentColor"
              >
                {shortDay(row.day)}
              </text>
            ) : null}
          </g>
        );
      })}

      <line
        x1={PAD.left}
        x2={VIEW_W - PAD.right}
        y1={baseline}
        y2={baseline}
        stroke="currentColor"
        strokeOpacity={0.7}
      />
      <text
        x={PAD.left + innerW / 2}
        y={VIEW_H - 4}
        textAnchor="middle"
        fontSize="10"
        fill="currentColor"
      >
        дата
      </text>
    </svg>
  );
}
