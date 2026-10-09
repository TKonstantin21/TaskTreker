import { describe, expect, it } from "vitest";

import { issueFilterSchema, type IssueFilter } from "@/lib/validation";
import { buildIssueWhere } from "@/server/services/issues";

/** Примитивная сборка where: чистая функция, БД не нужна. */
const where = (input: Record<string, unknown>) =>
  buildIssueWhere(issueFilterSchema.parse(input) as IssueFilter);

describe("buildIssueWhere: фильтр по спринту (SPEC 7.3.1)", () => {
  it("«Спринт: пустые» — только задачи без спринта", () => {
    expect(where({ sprint: "empty" })).toEqual({ sprintId: null });
  });

  it("конкретный спринт — только его задачи", () => {
    expect(where({ sprint: "clxyz0001" })).toEqual({ sprintId: "clxyz0001" });
  });

  it("без фильтра по спринту условие не появляется", () => {
    expect("sprintId" in where({})).toBe(false);
    expect(where({ statuses: "TODO" })).toEqual({ status: { in: ["TODO"] } });
  });

  it("фильтр по спринту сочетается с остальными условиями", () => {
    expect(where({ sprint: "empty", due: "none", labels: "Frontend" })).toEqual({
      sprintId: null,
      dueDate: null,
      labels: { some: { name: { in: ["Frontend"] } } },
    });
  });
});
