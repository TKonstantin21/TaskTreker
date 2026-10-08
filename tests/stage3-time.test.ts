import { describe, expect, it } from "vitest";

import {
  OVERRUN_THRESHOLD,
  estimateState,
  formatTimerClock,
  normalizeManualMinutes,
  timerMinutes,
  totalSpent,
} from "@/lib/time";

describe("timerMinutes (SPEC 7.3.2)", () => {
  it("активный таймер (endedAt=null) считается до now", () => {
    expect(
      timerMinutes({ startedAt: "2026-10-07T10:00:00", endedAt: null }, "2026-10-07T11:30:00"),
    ).toBe(90);
    expect(
      timerMinutes({ startedAt: "2026-10-07T10:00:00" }, "2026-10-07T10:01:30"),
    ).toBe(1);
  });

  it("завершённый таймер считается по endedAt, а не по now", () => {
    expect(
      timerMinutes(
        { startedAt: "2026-10-07T10:00:00", endedAt: "2026-10-07T10:45:00" },
        "2026-10-07T23:00:00",
      ),
    ).toBe(45);
    // now раньше завершения — результат тот же
    expect(
      timerMinutes(
        { startedAt: "2026-10-07T10:00:00", endedAt: "2026-10-07T10:45:00" },
        "2026-10-07T10:00:00",
      ),
    ).toBe(45);
  });

  it("дробные минуты отбрасываются вниз", () => {
    expect(
      timerMinutes({ startedAt: "2026-10-07T10:00:00" }, "2026-10-07T11:30:59"),
    ).toBe(90);
    expect(
      timerMinutes({ startedAt: "2026-10-07T10:00:00" }, "2026-10-07T10:00:59"),
    ).toBe(0);
  });

  it("endedAt <= startedAt → 0", () => {
    expect(
      timerMinutes(
        { startedAt: "2026-10-07T10:00:00", endedAt: "2026-10-07T10:00:00" },
        "2026-10-07T12:00:00",
      ),
    ).toBe(0);
    expect(
      timerMinutes(
        { startedAt: "2026-10-07T10:00:00", endedAt: "2026-10-07T09:00:00" },
        "2026-10-07T12:00:00",
      ),
    ).toBe(0);
  });

  it("некорректные даты → 0", () => {
    expect(timerMinutes({ startedAt: "не дата" }, "2026-10-07T12:00:00")).toBe(0);
    expect(
      timerMinutes({ startedAt: "2026-10-07T10:00:00", endedAt: "тоже не дата" }, "2026-10-07T12:00:00"),
    ).toBe(0);
    expect(
      timerMinutes({ startedAt: "2026-10-07T10:00:00" }, "не дата"),
    ).toBe(0);
  });

  it("now по умолчанию — текущий момент", () => {
    const startedAt = new Date(Date.now() - 90 * 60_000 - 1_000);
    expect(timerMinutes({ startedAt })).toBe(90);
  });
});

describe("totalSpent", () => {
  it("суммируирует записи с отсечением отрицательных", () => {
    expect(totalSpent([{ minutes: 30 }, { minutes: -5 }, { minutes: 45 }])).toBe(75);
    expect(totalSpent([{ minutes: -10 }, { minutes: -1 }])).toBe(0);
    expect(totalSpent([])).toBe(0);
    expect(totalSpent([{ minutes: 0 }])).toBe(0);
  });
});

describe("estimateState (SPEC 7.3.2)", () => {
  it("без оценки → overrun=false, ratio=null, overBy=0", () => {
    expect(estimateState(600, null)).toEqual({
      spent: 600,
      estimate: null,
      overrun: false,
      overBy: 0,
      ratio: null,
    });
    expect(estimateState(600, 0).ratio).toBeNull();
    expect(estimateState(600, 0).overrun).toBe(false);
  });

  it("ровно на оценке → overBy=0, overrun=false, ratio=1", () => {
    expect(estimateState(100, 100)).toEqual({
      spent: 100,
      estimate: 100,
      overrun: false,
      overBy: 0,
      ratio: 1,
    });
  });

  it("в пределах оценки → overBy=0, overrun=false", () => {
    const state = estimateState(75, 100);
    expect(state.overrun).toBe(false);
    expect(state.overBy).toBe(0);
    expect(state.ratio).toBe(0.75);
  });

  it("ровно +25% → overrun=false (граница строго больше)", () => {
    const state = estimateState(125, 100);
    expect(state.overrun).toBe(false);
    expect(state.overBy).toBe(25);
    expect(state.ratio).toBe(1.25);
    expect(OVERRUN_THRESHOLD).toBe(0.25);
  });

  it("больше +25% → overrun=true, overBy показывает превышение", () => {
    const state = estimateState(126, 100);
    expect(state.overrun).toBe(true);
    expect(state.overBy).toBe(26);
    expect(estimateState(500, 100).overrun).toBe(true);
  });

  it("ratio округляется до сотых", () => {
    expect(estimateState(100, 3).ratio).toBe(33.33);
    expect(estimateState(1, 3).ratio).toBe(0.33);
  });
});

describe("normalizeManualMinutes", () => {
  it("ограничивает диапазон 0..1440", () => {
    expect(normalizeManualMinutes(-5)).toBe(0);
    expect(normalizeManualMinutes(0)).toBe(0);
    expect(normalizeManualMinutes(1440)).toBe(1440);
    expect(normalizeManualMinutes(1441)).toBe(1440);
    expect(normalizeManualMinutes(99_999)).toBe(1440);
  });

  it("NaN и бесконечность → 0", () => {
    expect(normalizeManualMinutes(Number.NaN)).toBe(0);
    expect(normalizeManualMinutes(Number.POSITIVE_INFINITY)).toBe(0);
    expect(normalizeManualMinutes(Number.NEGATIVE_INFINITY)).toBe(0);
  });

  it("округляет до целых минут", () => {
    expect(normalizeManualMinutes(45.6)).toBe(46);
    expect(normalizeManualMinutes(45.4)).toBe(45);
    expect(normalizeManualMinutes(-0.6)).toBe(0);
  });
});

describe("formatTimerClock", () => {
  it("0 секунд → 0:00", () => {
    expect(formatTimerClock(0)).toBe("0:00");
  });

  it("65 сек → 1:05", () => {
    expect(formatTimerClock(65)).toBe("1:05");
  });

  it("3661 сек → 1:01:01", () => {
    expect(formatTimerClock(3661)).toBe("1:01:01");
  });

  it("отрицательные и дробные значения", () => {
    expect(formatTimerClock(-30)).toBe("0:00");
    expect(formatTimerClock(-0.5)).toBe("0:00");
    expect(formatTimerClock(65.9)).toBe("1:05");
    expect(formatTimerClock(59.9)).toBe("0:59");
  });

  it("границы форматов", () => {
    expect(formatTimerClock(59)).toBe("0:59");
    expect(formatTimerClock(60)).toBe("1:00");
    expect(formatTimerClock(3599)).toBe("59:59");
    expect(formatTimerClock(3600)).toBe("1:00:00");
    expect(formatTimerClock(7 * 3600 + 5 * 60 + 9)).toBe("7:05:09");
  });
});
