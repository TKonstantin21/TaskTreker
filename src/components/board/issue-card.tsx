"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bug,
  CheckSquare2,
  Sparkles,
  Wrench,
  ListChecks,
  CalendarClock,
  MessageSquare,
  Link2,
} from "lucide-react";
import { PRIORITY_META, TYPE_META, STATUS_META, type IssueTypeCode } from "@/lib/constants";
import { cn, formatDueDate, isOverdue } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives";
import { SpentEstimate, TimerButton, TimerClock } from "@/components/time/time-controls";
import type { IssueDto } from "@/server/services/issues";

const TYPE_ICONS: Record<IssueTypeCode, typeof Bug> = {
  TASK: CheckSquare2,
  FEATURE: Sparkles,
  BUG: Bug,
  CHORE: Wrench,
};

export function IssueTypeIcon({
  type,
  className,
}: {
  type: IssueTypeCode;
  className?: string;
}) {
  const Icon = TYPE_ICONS[type];
  return (
    <Icon
      size={13}
      aria-label={TYPE_META[type].title}
      className={cn("shrink-0", TYPE_META[type].accent, className)}
    />
  );
}

/** Карточка задачи для доски (SPEC 7.1.4). */
export function IssueCard({
  issue,
  compact = false,
  overlay = false,
  wipExceeded = false,
  onOpen,
  dragHandleProps,
  className,
}: {
  issue: IssueDto;
  compact?: boolean;
  overlay?: boolean;
  wipExceeded?: boolean;
  onOpen?: (issue: IssueDto) => void;
  dragHandleProps?: React.HTMLAttributes<HTMLElement>;
  className?: string;
}) {
  const checklistDone = issue.checklist.filter((item) => item.done).length;
  const hasChecklist = issue.checklist.length > 0;
  const overdue = isOverdue(issue.dueDate) && issue.status !== "DONE" && issue.status !== "CANCELED";

  const body = (
    <>
      <span
        className={cn("absolute inset-y-1 left-0 w-1 rounded-full", PRIORITY_META[issue.priority].bar)}
        aria-hidden
      />

      <div className="flex items-center gap-1.5 pl-2">
        <IssueTypeIcon type={issue.type} />
        <span className="font-mono text-[11px] text-muted-foreground">{issue.key}</span>
        {wipExceeded ? (
          <span className="ml-auto rounded bg-danger/15 px-1 text-[10px] font-medium text-danger">
            WIP
          </span>
        ) : null}
      </div>

      <p
        className={cn(
          "mt-1 pl-2 text-sm leading-snug",
          compact ? "line-clamp-2" : "line-clamp-3",
          issue.status === "CANCELED" && "text-muted-foreground line-through",
        )}
      >
        {issue.title}
      </p>

      {!compact && issue.description ? (
        <p className="mt-1 line-clamp-2 pl-2 text-xs text-muted-foreground">
          {issue.description.replace(/[#>*_`\[\]()]/g, "").slice(0, 140)}
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-1 pl-2">
        {issue.labels.slice(0, compact ? 2 : 3).map((label) => (
          <Badge key={label.id} color={label.color}>
            {label.name}
          </Badge>
        ))}
        {issue.labels.length > (compact ? 2 : 3) ? (
          <span className="text-[11px] text-muted-foreground">
            +{issue.labels.length - (compact ? 2 : 3)}
          </span>
        ) : null}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-2 text-[11px] text-muted-foreground">
        {issue.dueDate ? (
          <span
            className={cn("flex items-center gap-1", overdue && "font-medium text-danger")}
            title={`Дедлайн: ${formatDueDate(issue.dueDate)}`}
          >
            <CalendarClock size={12} aria-hidden />
            {formatDueDate(issue.dueDate)}
          </span>
        ) : null}

        {hasChecklist ? (
          <span
            className={cn(
              "flex items-center gap-1",
              checklistDone === issue.checklist.length && "text-success",
            )}
            title="Чеклист"
          >
            <ListChecks size={12} aria-hidden />
            {checklistDone}/{issue.checklist.length}
          </span>
        ) : null}

        <SpentEstimate spent={issue.spentMin} estimate={issue.estimateMin} compact />

        {issue.commentCount > 0 ? (
          <span className="flex items-center gap-1">
            <MessageSquare size={12} aria-hidden />
            {issue.commentCount}
          </span>
        ) : null}

        {issue.linkCount > 0 ? (
          <span className="flex items-center gap-1">
            <Link2 size={12} aria-hidden />
            {issue.linkCount}
          </span>
        ) : null}

        <span className="ml-auto flex items-center gap-1.5">
          {issue.status !== "BACKLOG" ? <span>{STATUS_META[issue.status].short}</span> : null}
          {issue.activeTimerStartedAt && !overlay ? (
            <TimerClock
              startedAt={issue.activeTimerStartedAt}
              className="font-medium text-accent"
            />
          ) : null}
          {overlay ? null : (
            <TimerButton issueKey={issue.key} running={Boolean(issue.activeTimerStartedAt)} />
          )}
        </span>
      </div>
    </>
  );

  const cardClass = cn(
    "relative block w-full rounded-lg border border-border bg-surface p-2.5 text-left shadow-sm",
    "transition-colors hover:border-ring/40",
    wipExceeded && "border-danger/70",
    overlay && "rotate-2 cursor-grabbing shadow-xl",
    className,
  );

  if (onOpen) {
    return (
      <div
        {...dragHandleProps}
        data-issue-key={issue.key}
        className="rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
        role="button"
        tabIndex={0}
        onClick={() => onOpen(issue)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpen(issue);
          }
        }}
        aria-label={`${issue.key}: ${issue.title}`}
      >
        <div className={cardClass}>{body}</div>
      </div>
    );
  }

  return (
    <Link
      href={`/tasks/${issue.key}`}
      data-issue-key={issue.key}
      className={cn("rounded-lg block", dragHandleProps ? "" : "")}
    >
      <div className={cardClass}>{body}</div>
    </Link>
  );
}