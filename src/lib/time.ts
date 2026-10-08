/**
 * Учёт времени (SPEC 7.3.2): расчёт длительности таймера, сумм и
 * предупреждений о перерасходе. Только чистые функции.
 */

/** Порог перерасхода оценки: предупреждение при > 25 % (SPEC 7.3.2). */
export const OVERRUN_THRESHOLD = 0.25;

export type TimerLike = {
  startedAt: Date | string;
  endedAt?: Date | string | null;
};

function ms(value: Date | string): number {
  return (value instanceof Date ? value : new Date(value)).getTime();
}

/**
 * Длительность таймера в минутах. Активный таймер считается до `now` —
 * клиент пересчитывает раз в секунду, поэтому здесь время приходит снаружи
 * (SPEC 7.3.2: таймер отображает серверное now − startedAt).
 */
export function timerMinutes(timer: TimerLike, now: Date | string = new Date()): number {
  const start = ms(timer.startedAt);
  if (Number.isNaN(start)) return 0;
  const end = timer.endedAt ? ms(timer.endedAt) : ms(now);
  if (Number.isNaN(end) || end <= start) return 0;
  return Math.floor((end - start) / 60_000);
}

/** Сумма завершённых записей времени по задаче. */
export function totalSpent(entries: { minutes: number }[]): number {
  return entries.reduce((sum, entry) => sum + Math.max(0, entry.minutes), 0);
}

export type EstimateState = {
  spent: number;
  estimate: number | null;
  /** Превышение оценки более чем на 25 %. */
  overrun: boolean;
  /** Превышение в минутах (0, если оценки нет или перерасхода нет). */
  overBy: number;
  ratio: number | null;
};

/** Состояние «затрачено / оценено» для карточки и страницы задачи. */
export function estimateState(spent: number, estimate: number | null): EstimateState {
  if (!estimate || estimate <= 0) {
    return { spent, estimate, overrun: false, overBy: 0, ratio: null };
  }
  const overBy = Math.max(0, spent - estimate);
  return {
    spent,
    estimate,
    overrun: spent > estimate * (1 + OVERRUN_THRESHOLD),
    overBy,
    ratio: Math.round((spent / estimate) * 100) / 100,
  };
}

/** Округление ручного ввода: минуты — целые, от 1 до 24 ч. */
export function normalizeManualMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return 0;
  return Math.min(1440, Math.max(0, Math.round(minutes)));
}

/** ЧЧ:ММ для отображения текущей сессии таймера (например 1:05:09 / 0:09). */
export function formatTimerClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}
