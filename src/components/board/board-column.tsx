"use client";

import * as React from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { STATUS_META, type IssueStatusCode } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { IssueCard } from "@/components/board/issue-card";
import type { IssueDto } from "@/server/services/issues";

/** Колонка доски (SPEC 7.1.4). */
export function BoardColumn({
  status,
  issues,
  wipLimit,
  compact,
  onOpenIssue,
  label,
}: {
  status: IssueStatusCode;
  issues: IssueDto[];
  wipLimit?: number | null;
  compact?: boolean;
  onOpenIssue: (issue: IssueDto) => void;
  /** Переименование колонки: «Отложено» для бэклога в режиме спринта (SPEC 7.3.1). */
  label?: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status, data: { status } });
  const meta = STATUS_META[status];
  const title = label ?? meta.title;
  const overLimit =
    wipLimit !== null && wipLimit !== undefined && issues.length > wipLimit;

  return (
    <section
      className="flex h-full w-[280px] shrink-0 flex-col rounded-xl border border-border bg-surface-2/60 lg:w-auto lg:min-w-[260px] lg:flex-1"
      aria-label={`Колонка «${title}», задач: ${issues.length}`}
    >
      <header className="flex items-center gap-2 px-3 py-2.5">
        <span className={cn("h-2 w-2 rounded-full", meta.dot)} aria-hidden />
        <h2 className="text-xs font-semibold uppercase tracking-wide">{label ?? meta.short}</h2>
        <span className="rounded bg-surface px-1.5 text-[11px] text-muted-foreground">
          {issues.length}
        </span>
        {overLimit ? (
          <span
            className="rounded bg-danger/15 px-1.5 text-[11px] font-medium text-danger"
            title={`WIP-лимит: ${wipLimit}`}
          >
            лимит {wipLimit}
          </span>
        ) : null}
      </header>

      <div
        ref={setNodeRef}
        className={cn("scrollbar-slim flex-1 space-y-2 overflow-y-auto px-2 pb-3", isOver && "drop-target")}
        style={{ minHeight: 120 }}
      >
        <SortableContext items={issues.map((issue) => issue.id)} strategy={verticalListSortingStrategy}>
          {issues.map((issue) => (
            <SortableIssueCard key={issue.id} issue={issue} compact={compact} onOpen={onOpenIssue} />
          ))}
        </SortableContext>

        {issues.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
            {isOver ? "Отпустите, чтобы перенести" : "Пусто"}
          </p>
        ) : null}
      </div>
    </section>
  );
}

function SortableIssueCard({
  issue,
  compact,
  onOpen,
}: {
  issue: IssueDto;
  compact?: boolean;
  onOpen: (issue: IssueDto) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: issue.id,
    data: { status: issue.status },
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined, transition }}
      className={cn(isDragging && "opacity-40")}
    >
      <IssueCard
        issue={issue}
        compact={compact}
        onOpen={onOpen}
        dragHandleProps={{ ...attributes, ...listeners }}
      />
    </div>
  );
}