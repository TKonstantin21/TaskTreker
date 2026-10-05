/**
 * Дробная позиция для сортировки карточек внутри колонки (SPEC 5.5).
 *
 * Позиция — число с дробной частью. При вставке между соседями берётся
 * середина: (prev + next) / 2. Если соседи стали неразличимы из-за
 * точности float64, возвращается null — вызывающий код обязан нормализовать
 * колонку и повторить вычисление.
 */
export const DEFAULT_STEP = 1000;

export function computePosition(
  prev: number | null,
  next: number | null,
  step: number = DEFAULT_STEP,
): number | null {
  if (prev === null && next === null) return step;
  if (prev === null) return (next as number) - step;
  if (next === null) return prev + step;

  const mid = (prev + next) / 2;
  // Слипание соседей: середина не отличается от границ.
  if (mid <= prev || mid >= next) return null;
  return mid;
}

/** Позиции для нормализации колонки: step, 2*step, 3*step, ... */
export function normalizedPositions(count: number, step: number = DEFAULT_STEP): number[] {
  return Array.from({ length: count }, (_, i) => (i + 1) * step);
}

/** Сортировка по позиции с стабильнымtie-break по дате создания и id. */
export function compareByPosition(
  a: { position: number; createdAt: Date | string; id: string },
  b: { position: number; createdAt: Date | string; id: string },
): number {
  if (a.position !== b.position) return a.position - b.position;
  const at = new Date(a.createdAt).getTime();
  const bt = new Date(b.createdAt).getTime();
  if (at !== bt) return at - bt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}