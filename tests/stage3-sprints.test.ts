import { describe, expect, it } from "vitest";

import { AppError } from "@/lib/errors";
import {
  CLOSE_DECISIONS,
  assertSprintEditable,
  isSprintClosed,
  parseSprintMeta,
  serializeSprintMeta,
  sprintState,
  validateActiveSprint,
  validateSprintClose,
  type CloseDecision,
  type SprintLike,
  type SprintMeta,
} from "@/lib/sprints";

/** Ловим ошибку, чтобы проверить code/fields, а не только факт выброса. */
function caught(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return undefined;
}

describe("sprintState / isSprintClosed (SPEC 7.3.1)", () => {
  it("закрыт важнее активного: closedAt + startedAt → closed", () => {
    const sprint: SprintLike = {
      startedAt: "2026-10-01T09:00:00.000Z",
      closedAt: "2026-10-07T12:00:00.000Z",
    };
    expect(sprintState(sprint)).toBe("closed");
    expect(isSprintClosed(sprint)).toBe(true);
  });

  it("стартованный, но не закрытый спринт → active", () => {
    const sprint: SprintLike = { startedAt: new Date("2026-10-01T09:00:00Z"), closedAt: null };
    expect(sprintState(sprint)).toBe("active");
    expect(isSprintClosed(sprint)).toBe(false);
  });

  it("без старта и без закрытия → planned", () => {
    expect(sprintState({ startedAt: null, closedAt: null })).toBe("planned");
    expect(sprintState({ closedAt: null })).toBe("planned");
    expect(isSprintClosed({ closedAt: null })).toBe(false);
  });

  it("closedAt задан объектом Date → closed", () => {
    expect(sprintState({ startedAt: null, closedAt: new Date() })).toBe("closed");
  });
});

describe("validateSprintClose (критерий 7.3 №1)", () => {
  it("нет незакрытых задач → возвращает decision ?? KEEP", () => {
    expect(validateSprintClose(0, null)).toBe("KEEP");
    expect(validateSprintClose(0, undefined)).toBe("KEEP");
    expect(validateSprintClose(0, "BACKLOG")).toBe("BACKLOG");
  });

  it("незакрытые задачи и decision=null → AppError VALIDATION_FAILED с fields.decision", () => {
    const error = caught(() => validateSprintClose(3, null));
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("VALIDATION_FAILED");
    expect((error as AppError).fields?.decision).toBeTruthy();
  });

  it("незакрытые задачи и decision=undefined → тоже ошибка", () => {
    const error = caught(() => validateSprintClose(1, undefined));
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("VALIDATION_FAILED");
  });

  it("незакрытые задачи и мусорный decision → ошибка с path decision", () => {
    const error = caught(() => validateSprintClose(2, "MAYBE" as CloseDecision));
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("VALIDATION_FAILED");
    expect((error as AppError).fields?.decision).toBeTruthy();
  });

  it("незакрытые задачи и валидный decision → возвращается как есть", () => {
    for (const decision of CLOSE_DECISIONS) {
      expect(validateSprintClose(5, decision)).toBe(decision);
    }
  });
});

describe("assertSprintEditable (закрытый спринт read-only)", () => {
  it("закрытый спринт с closedAt строкой ISO → AppError CONFLICT", () => {
    const error = caught(() =>
      assertSprintEditable({ startedAt: "2026-10-01", closedAt: "2026-10-07T12:00:00.000Z" }),
    );
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("CONFLICT");
    expect((error as AppError).status).toBe(409);
  });

  it("закрытый спринт с closedAt Date → AppError CONFLICT", () => {
    const error = caught(() => assertSprintEditable({ startedAt: null, closedAt: new Date() }));
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("CONFLICT");
  });

  it("открытый спринт → не бросает", () => {
    expect(() =>
      assertSprintEditable({ startedAt: "2026-10-01", closedAt: null }),
    ).not.toThrow();
    expect(() => assertSprintEditable({ startedAt: null, closedAt: null })).not.toThrow();
  });

  it("спринта нет (null/undefined) → не бросает", () => {
    expect(() => assertSprintEditable(null)).not.toThrow();
    expect(() => assertSprintEditable(undefined)).not.toThrow();
  });
});

describe("validateActiveSprint (один активный спринт на проект)", () => {
  it("чужой активный спринт → CONFLICT", () => {
    const error = caught(() => validateActiveSprint("sprint-1", "sprint-2"));
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("CONFLICT");
  });

  it("тот же id → ок", () => {
    expect(() => validateActiveSprint("sprint-1", "sprint-1")).not.toThrow();
  });

  it("активного спринта нет → ок", () => {
    expect(() => validateActiveSprint(null, "sprint-1")).not.toThrow();
  });
});

describe("parseSprintMeta / serializeSprintMeta", () => {
  it("null, undefined и пустая строка → {}", () => {
    expect(parseSprintMeta(null)).toEqual({});
    expect(parseSprintMeta(undefined)).toEqual({});
    expect(parseSprintMeta("")).toEqual({});
  });

  it("битый JSON и JSON-массив → {} (доска не падает)", () => {
    expect(parseSprintMeta("{oops")).toEqual({});
    expect(parseSprintMeta("[1,2,3]")).toEqual({});
    expect(parseSprintMeta("42")).toEqual({});
    expect(parseSprintMeta("null")).toEqual({});
  });

  it("валидный JSON → объект meta", () => {
    const meta: SprintMeta = {
      startSnapshot: ["WEB-1", "WEB-2"],
      closeStats: { total: 5, done: 3, open: 2, spentMin: 120 },
    };
    expect(parseSprintMeta(JSON.stringify(meta))).toEqual(meta);
  });

  it("round-trip: parse(serialize(meta)) === meta", () => {
    const meta: SprintMeta = {
      startSnapshot: [],
      closeStats: { total: 0, done: 0, open: 0, spentMin: 0 },
    };
    const restored = parseSprintMeta(serializeSprintMeta(meta));
    expect(restored).toEqual(meta);
    expect(parseSprintMeta(serializeSprintMeta({}))).toEqual({});
  });
});
