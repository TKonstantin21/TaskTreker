import {
  ISSUE_STATUSES,
  PRIORITIES,
  TYPE_META,
  type IssueStatusCode,
  type IssueTypeCode,
  type PriorityCode,
} from "@/lib/constants";

/** Состояние панели фильтров. Живёт в query-параметрах, а не в React-состоянии. */
export type BoardFilters = {
  statuses: IssueStatusCode[];
  priorities: PriorityCode[];
  types: IssueTypeCode[];
  labels: string[];
  labelMode: "any" | "all";
  search: string;
  due: "" | "overdue" | "today" | "week" | "none";
  /** `empty` — задачи без спринта («Спринт: пустые»), id спринта — только задачи в нём */
  sprint: "" | "empty" | string;
};

export const EMPTY_FILTERS: BoardFilters = {
  statuses: [],
  priorities: [],
  types: [],
  labels: [],
  labelMode: "any",
  search: "",
  due: "",
  sprint: "",
};

export const SORT_OPTIONS = [
  { value: "manual", label: "Вручную (drag & drop)" },
  { value: "priority", label: "По приоритету" },
  { value: "dueDate", label: "По дедлайну" },
  { value: "updatedAt", label: "По обновлению" },
  { value: "createdAt", label: "По дате создания" },
  { value: "key", label: "По ключу" },
] as const;

export type SortValue = (typeof SORT_OPTIONS)[number]["value"];

const SORT_VALUES = new Set<string>(SORT_OPTIONS.map((option) => option.value));

export function isSortValue(value: unknown): value is SortValue {
  return typeof value === "string" && SORT_VALUES.has(value);
}

export function parseSort(raw: unknown, fallback: SortValue = "manual"): SortValue {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return isSortValue(value) ? value : fallback;
}

export function filtersToParams(filters: BoardFilters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.statuses.length > 0) params.status = filters.statuses.join(",");
  if (filters.priorities.length > 0) params.priority = filters.priorities.join(",");
  if (filters.types.length > 0) params.type = filters.types.join(",");
  if (filters.labels.length > 0) params.label = filters.labels.join(",");
  if (filters.labelMode === "all") params.labelMode = "all";
  if (filters.search.trim()) params.search = filters.search.trim();
  if (filters.due) params.due = filters.due;
  if (filters.sprint) params.sprint = filters.sprint;
  return params;
}

function splitList(raw: string | null): string[] {
  return (raw ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function filtersFromParams(params: URLSearchParams): BoardFilters {
  const sprintRaw = params.get("sprint") ?? "";
  const sprint = sprintRaw.trim();
  return {
    statuses: splitList(params.get("status")).filter((item): item is IssueStatusCode =>
      (ISSUE_STATUSES as readonly string[]).includes(item),
    ),
    priorities: splitList(params.get("priority")).filter((item): item is PriorityCode =>
      (PRIORITIES as readonly string[]).includes(item),
    ),
    types: splitList(params.get("type")).filter((item): item is IssueTypeCode =>
      (Object.keys(TYPE_META) as string[]).includes(item),
    ),
    labels: splitList(params.get("label")),
    labelMode: params.get("labelMode") === "all" ? "all" : "any",
    search: params.get("search") ?? "",
    due:
      (["overdue", "today", "week", "none"] as const).find((item) => item === params.get("due")) ?? "",
    sprint: sprint === "empty" ? "empty" : sprint || "",
  };
}

type SearchParamsRecord = Record<string, string | string[] | undefined>;

/** Разбор `searchParams` страницы Next.js в ту же структуру, что и URL. */
export function parseFilters(raw: SearchParamsRecord): BoardFilters {
  const first = (key: string): string | null => {
    const value = raw[key];
    if (Array.isArray(value)) return value[0] ?? null;
    return value ?? null;
  };

  const params = new URLSearchParams();
  for (const key of ["status", "priority", "type", "label", "labelMode", "search", "due", "sprint"]) {
    const value = first(key);
    if (value !== null) params.set(key, value);
  }

  return filtersFromParams(params);
}

export function countActiveFilters(filters: BoardFilters): number {
  return (
    filters.statuses.length +
    filters.priorities.length +
    filters.types.length +
    filters.labels.length +
    (filters.due ? 1 : 0) +
    (filters.sprint ? 1 : 0) +
    (filters.search.trim() ? 1 : 0)
  );
}