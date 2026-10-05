"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  EMPTY_FILTERS,
  filtersFromParams,
  filtersToParams,
  type BoardFilters,
  type SortValue,
} from "@/lib/filter-params";
import { FilterBar, type SavedView } from "@/components/filters/filter-bar";

type LabelOption = { id: string; name: string; color: string };

/**
 * Держит состояние фильтров в query-параметрах: ссылку на отфильтрованную
 * доску можно передать коллеге или сохранить в закладках (SPEC 7.1.7).
 */
export function useBoardFilters(defaultSort: SortValue) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const filters = React.useMemo(() => filtersFromParams(new URLSearchParams(searchParams.toString())), [searchParams]);
  const sort = React.useMemo(() => {
    const raw = searchParams.get("sort");
    return raw === "priority" || raw === "dueDate" || raw === "updatedAt" || raw === "createdAt" || raw === "key"
      ? (raw satisfies SortValue)
      : defaultSort;
  }, [searchParams, defaultSort]);

  const apply = React.useCallback(
    (next: BoardFilters) => {
      const params = filtersToParams(next);
      const query = new URLSearchParams(params).toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  const setSort = React.useCallback(
    (next: SortValue) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "manual") params.delete("sort");
      else params.set("sort", next);
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams],
  );

  return { filters, apply, sort, setSort, reset: () => apply(EMPTY_FILTERS) };
}

export function FilterBarClient({
  labels,
  savedViews,
  view,
  boardHref,
  listHref,
  defaultSort,
}: {
  labels: LabelOption[];
  savedViews: SavedView[];
  view: "board" | "list";
  boardHref: string;
  listHref: string;
  defaultSort: SortValue;
}) {
  const { filters, apply, sort, setSort } = useBoardFilters(defaultSort);

  return (
    <FilterBar
      filters={filters}
      onChange={apply}
      sort={sort}
      onSortChange={setSort}
      view={view}
      labelOptions={labels}
      savedViews={savedViews}
      boardHref={boardHref}
      listHref={listHref}
    />
  );
}