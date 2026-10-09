import { describe, expect, it } from "vitest";

import {
  EMPTY_FILTERS,
  SORT_OPTIONS,
  countActiveFilters,
  filtersFromParams,
  filtersToParams,
  isSortValue,
  parseFilters,
  parseSort,
  type BoardFilters,
} from "@/lib/filter-params";

const full: BoardFilters = {
  statuses: ["TODO", "IN_PROGRESS"],
  priorities: ["HIGH"],
  types: ["BUG"],
  labels: ["Frontend"],
  labelMode: "all",
  search: "  юнит-тесты  ",
  due: "today",
  sprint: "",
};

describe("фильтры <-> query-параметры (SPEC 7.1.7)", () => {
  it("пустые фильтры не дают ни одного параметра", () => {
    expect(filtersToParams(EMPTY_FILTERS)).toEqual({});
    expect(countActiveFilters(EMPTY_FILTERS)).toBe(0);
  });

  it("полный набор фильтров сериализуется в одиночные параметры", () => {
    expect(filtersToParams(full)).toEqual({
      status: "TODO,IN_PROGRESS",
      priority: "HIGH",
      type: "BUG",
      label: "Frontend",
      labelMode: "all",
      search: "юнит-тесты",
      due: "today",
    });
  });

  it("labelMode=all не попадает в URL, пока режим any", () => {
    const params = filtersToParams({ ...full, labelMode: "any" });
    expect("labelMode" in params).toBe(false);
    // labelMode в счётчик не входит — сравниваем с полным набором критериев
    expect(countActiveFilters({ ...full, labelMode: "any" })).toBe(countActiveFilters(full));
    expect(countActiveFilters(full)).toBe(7);
  });

  it("разбор URL: неизвестные значения отбрасываются", () => {
    const parsed = filtersFromParams(
      new URLSearchParams("status=TODO,GARBAGE&priority=nope,URGENT&type=BUG,EPIC&label=a,,b&due=nope"),
    );
    expect(parsed.statuses).toEqual(["TODO"]);
    expect(parsed.priorities).toEqual(["URGENT"]);
    expect(parsed.types).toEqual(["BUG"]);
    expect(parsed.labels).toEqual(["a", "b"]);
    expect(parsed.due).toBe("");
    expect(parsed.labelMode).toBe("any");
    expect(parsed.search).toBe("");
  });

  it("спринт: «пустые» и конкретный спринт проходят через URL (SPEC 7.3.1)", () => {
    expect(filtersToParams({ ...EMPTY_FILTERS, sprint: "empty" })).toEqual({ sprint: "empty" });
    expect(filtersFromParams(new URLSearchParams("sprint=empty")).sprint).toBe("empty");
    expect(filtersFromParams(new URLSearchParams("sprint=clxyz0001")).sprint).toBe("clxyz0001");
    expect(filtersFromParams(new URLSearchParams("sprint=")).sprint).toBe("");
    expect(countActiveFilters({ ...EMPTY_FILTERS, sprint: "empty" })).toBe(1);
    expect(parseFilters({ sprint: "empty" }).sprint).toBe("empty");
  });

  it("round-trip: фильтры -> параметры -> фильтры", () => {
    const params = new URLSearchParams(filtersToParams(full));
    const back = filtersFromParams(params);
    expect(back).toEqual({ ...full, search: "юнит-тесты" });
  });

  it("parseFilters разбирает searchParams страницы Next.js", () => {
    expect(parseFilters({ status: ["TODO", "DONE"], due: "week" })).toEqual({
      ...EMPTY_FILTERS,
      statuses: ["TODO"],
      due: "week",
    });
    expect(parseFilters({})).toEqual(EMPTY_FILTERS);
    expect(parseFilters({ search: "хук" }).search).toBe("хук");
  });

  it("countActiveFilters считает выбранные критерии", () => {
    expect(countActiveFilters(full)).toBe(7);
    expect(countActiveFilters({ ...EMPTY_FILTERS, search: "  " })).toBe(0);
    expect(countActiveFilters({ ...EMPTY_FILTERS, due: "overdue" })).toBe(1);
  });
});

describe("сортировка", () => {
  it("OPTIONS покрывают все значения сортировки", () => {
    expect(SORT_OPTIONS.map((option) => option.value)).toEqual([
      "manual",
      "priority",
      "dueDate",
      "updatedAt",
      "createdAt",
      "key",
    ]);
  });

  it("isSortValue пропускает только известные значения", () => {
    expect(isSortValue("priority")).toBe(true);
    expect(isSortValue("title")).toBe(false);
    expect(isSortValue(undefined)).toBe(false);
    expect(isSortValue(["manual"])).toBe(false);
  });

  it("parseSort берёт fallback для мусора и первый элемент массива", () => {
    expect(parseSort("dueDate")).toBe("dueDate");
    expect(parseSort("мусор")).toBe("manual");
    expect(parseSort(undefined, "priority")).toBe("priority");
    expect(parseSort(["key", "manual"])).toBe("key");
  });
});
