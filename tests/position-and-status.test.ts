import { describe, expect, it } from "vitest";
import { computePosition, normalizedPositions } from "@/lib/position";
import {
  canTransition,
  isTerminalStatus,
  nextStatuses,
  BOARD_STATUSES,
  ISSUE_STATUSES,
  type IssueStatusCode,
} from "@/lib/constants";

describe("positions", () => {
  it("кладёт карточку между соседями", () => {
    expect(computePosition(1000, 2000)).toBe(1500);
  });

  it("кладёт карточку перед верхним соседом", () => {
    expect(computePosition(null, 1000)).toBe(0);
  });

  it("кладёт карточку в конец, если нижнего соседа нет", () => {
    expect(computePosition(1000, null)).toBe(2000);
  });

  it("кладёт карточку в пустую колонку", () => {
    expect(computePosition(null, null)).toBe(1000);
  });

  it("нормализует колонку в шаг 1000", () => {
    expect(normalizedPositions(3)).toEqual([1000, 2000, 3000]);
    expect(normalizedPositions(0)).toEqual([]);
  });
});

describe("status transitions (SPEC 5.2)", () => {
  it("из терминальных статусов доступно только переоткрытие в BACKLOG", () => {
    const terminal: IssueStatusCode[] = ["DONE", "CANCELED"];
    for (const from of terminal) {
      expect(isTerminalStatus(from)).toBe(true);
      expect(nextStatuses(from)).toEqual(["BACKLOG"]);
      for (const to of ISSUE_STATUSES) {
        if (to === "BACKLOG") expect(canTransition(from, to)).toBe(true);
        else expect(canTransition(from, to)).toBe(false);
      }
    }
  });

  it("запрещает переход из завершённого в DONE повторно", () => {
    expect(canTransition("DONE", "DONE")).toBe(false);
    expect(canTransition("CANCELED", "DONE")).toBe(false);
  });

  it("разрешает обычный путь BACKLOG -> TODO -> IN_PROGRESS -> IN_REVIEW -> DONE", () => {
    expect(canTransition("BACKLOG", "TODO")).toBe(true);
    expect(canTransition("TODO", "IN_PROGRESS")).toBe(true);
    expect(canTransition("IN_PROGRESS", "IN_REVIEW")).toBe(true);
    expect(canTransition("IN_REVIEW", "DONE")).toBe(true);
  });

  it("разрешает откат назад на любом активном шаге", () => {
    expect(canTransition("IN_REVIEW", "IN_PROGRESS")).toBe(true);
    expect(canTransition("IN_PROGRESS", "TODO")).toBe(true);
  });

  it("на доске не должны быть терминальные статусы DONE/CANCELED", () => {
    expect(BOARD_STATUSES).toContain("BACKLOG");
    expect(BOARD_STATUSES).not.toContain("DONE");
    expect(BOARD_STATUSES).not.toContain("CANCELED");
  });
});