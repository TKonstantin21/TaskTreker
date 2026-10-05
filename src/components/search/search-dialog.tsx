"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search, Loader2, CornerDownLeft } from "lucide-react";
import { searchIssues } from "@/app/actions/search";
import type { SearchHit } from "@/app/actions/search";
import { STATUS_META, TYPE_META } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/dialog";

/** Поиск по задачам: клавиша `/` или кнопка в шапке (SPEC 7.1.7). */
export function SearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [hits, setHits] = React.useState<SearchHit[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open) return;
    setQuery("");
    setHits([]);
    setActive(0);
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    return () => clearTimeout(timer);
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setHits([]);
      return;
    }

    setLoading(true);
    let cancelled = false;
    // Небольшая задержка, чтобы не бить по серверу на каждый символ.
    const timer = setTimeout(async () => {
      const result = await searchIssues(trimmed, 15);
      if (!cancelled) {
        setHits(result);
        setActive(0);
        setLoading(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setLoading(false);
    };
  }, [query, open]);

  const go = React.useCallback(
    (hit: SearchHit) => {
      onOpenChange(false);
      router.push(`/tasks/${hit.key}`);
    },
    [onOpenChange, router],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Поиск по задачам"
        description="Ищет по ключу, названию и описанию задачи."
        size="md"
        footer={
          <>
            <span className="mr-auto self-center text-xs text-muted-foreground">
              <Kbd>↑</Kbd> <Kbd>↓</Kbd> — выбор, <Kbd>Enter</Kbd> — открыть, <Kbd>Esc</Kbd> — закрыть
            </span>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="relative">
            <Search
              size={15}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setActive((prev) => Math.min(prev + 1, hits.length - 1));
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActive((prev) => Math.max(prev - 1, 0));
                } else if (event.key === "Enter" && hits[active]) {
                  event.preventDefault();
                  go(hits[active]);
                }
              }}
              placeholder="Начните вводить: название, ключ (ACM-12) или текст описания"
              className="h-9 w-full rounded-md border border-border bg-surface pl-8 pr-8 text-sm focus-visible:outline-2 focus-visible:outline-ring"
              aria-label="Поисковый запрос"
            />
            {loading ? (
              <Loader2
                size={14}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground"
                aria-hidden
              />
            ) : null}
          </div>

          <div className="max-h-80 overflow-y-auto scrollbar-slim">
            {query.trim().length === 0 ? (
              <p className="px-1 py-3 text-sm text-muted-foreground">
                Введите минимум 2 символа.
              </p>
            ) : hits.length === 0 && !loading ? (
              <p className="px-1 py-3 text-sm text-muted-foreground">
                Ничего не найдено по запросу «{query.trim()}».
              </p>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {hits.map((hit, index) => (
                  <li key={hit.id}>
                    <button
                      type="button"
                      onMouseEnter={() => setActive(index)}
                      onClick={() => go(hit)}
                      className={cn(
                        "flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors",
                        index === active ? "bg-surface-2" : "hover:bg-surface-2",
                      )}
                    >
                      <span className="mt-0.5 shrink-0 font-mono text-[11px] text-muted-foreground">
                        {hit.key}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{hit.title}</span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span>{hit.projectKey}</span>
                          <span aria-hidden>·</span>
                          <span>{STATUS_META[hit.status].title}</span>
                          <span aria-hidden>·</span>
                          <span>{TYPE_META[hit.type].title}</span>
                        </span>
                      </span>
                      {index === active ? (
                        <CornerDownLeft size={13} className="mt-1 shrink-0 text-muted-foreground" aria-hidden />
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="mx-0.5 inline-block rounded border border-border bg-surface-2 px-1 py-px font-mono text-[10px]">
      {children}
    </kbd>
  );
}