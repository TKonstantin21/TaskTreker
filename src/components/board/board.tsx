"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { restrictToWindowEdges } from "@dnd-kit/modifiers";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Info, MoveHorizontal, ChevronRight } from "lucide-react";
import { BOARD_STATUSES, STATUS_META, type IssueStatusCode } from "@/lib/constants";
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/ui/primitives";
import { BoardColumn } from "@/components/board/board-column";
import { IssueCard } from "@/components/board/issue-card";
import { IssuePreview } from "@/components/board/issue-preview";
import { ConfirmDoneDialog } from "@/components/time/time-controls";
import { useHotkeys } from "@/lib/keyboard";
import { useOfflineQueue } from "@/components/offline/offline-provider";
import { actionMoveIssue, actionMoveIssueToNeighbours } from "@/app/actions";
import { actionSetIssueSprint } from "@/app/actions/stage3";
import { compareByPosition } from "@/lib/position";
import { cn } from "@/lib/utils";
import type { IssueDto } from "@/server/services/issues";

/** Результат ленивого спавна повторяющихся задач при открытии доски. */
export type SpawnNotice = { created: string[]; autoCompleted: string[] };

/** Клавиши 1–5 на доске: статусы в порядке канбана (SPEC, этап 4). */
const DIGIT_STATUSES: IssueStatusCode[] = [
  "BACKLOG",
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "DONE",
];

type DropNeighbours = { status: IssueStatusCode; beforeId: string | null; afterId: string | null };

/**
 * Считает, между какими карточками вставить перетаскиваемую задачу.
 * Перетаскиваемая карточка исключается из списка целевой колонки,
 * иначе она «встречает» саму себя и индекс считается неверно.
 */
export function computeDropNeighbours(
  all: IssueDto[],
  movingId: string,
  overId: string,
): DropNeighbours | null {
  const moving = all.find((issue) => issue.id === movingId);
  if (!moving) return null;

  const isStatusColumn = (BOARD_STATUSES as readonly string[]).includes(overId);

  if (isStatusColumn) {
    const status = overId as IssueStatusCode;
    const column = columnOf(all, status).filter((issue) => issue.id !== movingId);
    return {
      status,
      beforeId: column.at(-1)?.id ?? null,
      afterId: null,
    };
  }

  const target = all.find((issue) => issue.id === overId);
  if (!target) return null;

  const status = target.status;
  const column = columnOf(all, status).filter((issue) => issue.id !== movingId);
  const overIndex = column.findIndex((issue) => issue.id === overId);
  if (overIndex < 0) return null;

  // Двигаемся вниз внутри той же колонки — вставляем после карточки-цели.
  const sameColumn = moving.status === status;
  const movingIndex = columnOf(all, moving.status).findIndex((issue) => issue.id === movingId);
  const insertIndex = sameColumn && movingIndex < overIndex ? overIndex + 1 : overIndex;

  return {
    status,
    beforeId: column[insertIndex - 1]?.id ?? null,
    afterId: column[insertIndex]?.id ?? null,
  };
}

function columnOf(all: IssueDto[], status: IssueStatusCode): IssueDto[] {
  return all.filter((issue) => issue.status === status).sort(compareByPosition);
}

/** Доска задач проекта (SPEC 7.1.4). */
export function Board({
  initialIssues,
  wipLimit,
  compact,
  emptyState,
  sprintPanel,
  spawnNotice,
  sprintMode = false,
}: {
  initialIssues: IssueDto[];
  wipLimit?: number | null;
  compact?: boolean;
  emptyState?: React.ReactNode;
  /** Слот панели спринта справа от колонок (SPEC 7.3.1). */
  sprintPanel?: React.ReactNode;
  /** Результат ленивого спавна повторов — показывается тостом один раз. */
  spawnNotice?: SpawnNotice | null;
  /**
   * Режим спринта (доска отфильтрована по спринту): колонка «Отложено»
   * (бэклог спринта) скрыта по умолчанию и включается кнопкой (SPEC 7.3.1).
   */
  sprintMode?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const { online, enqueueMove, enqueueSprint } = useOfflineQueue();
  const [issues, setIssues] = React.useState(initialIssues);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<IssueDto | null>(null);
  const [showBacklog, setShowBacklog] = React.useState(false);

  React.useEffect(() => {
    setIssues(initialIssues);
  }, [initialIssues]);

  const spawnShown = React.useRef(false);
  React.useEffect(() => {
    if (!spawnNotice || spawnShown.current) return;
    if (spawnNotice.created.length === 0 && spawnNotice.autoCompleted.length === 0) return;
    spawnShown.current = true;
    if (spawnNotice.created.length > 0) {
      toast.push({
        tone: "success",
        title: `Создано задач по повтору: ${spawnNotice.created.length}`,
        description: spawnNotice.created.join(", "),
      });
    }
    if (spawnNotice.autoCompleted.length > 0) {
      toast.push({
        tone: "info",
        title: "Предыдущие экземпляры переведены в DONE",
        description: spawnNotice.autoCompleted.join(", "),
      });
    }
  }, [spawnNotice, toast]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const byStatus = React.useMemo(() => {
    const map = new Map<IssueStatusCode, IssueDto[]>();
    for (const status of BOARD_STATUSES) map.set(status, []);
    for (const issue of issues) {
      const list = map.get(issue.status);
      if (list) list.push(issue);
    }
    for (const list of map.values()) list.sort(compareByPosition);
    return map;
  }, [issues]);

  const activeIssue = activeId ? (issues.find((issue) => issue.id === activeId) ?? null) : null;

  // В режиме спринта колонка «Отложено» (бэклог спринта) скрыта по умолчанию.
  const visibleStatuses = React.useMemo(
    () =>
      sprintMode && !showBacklog
        ? BOARD_STATUSES.filter((status) => status !== "BACKLOG")
        : BOARD_STATUSES,
    [sprintMode, showBacklog],
  );
  const backlogCount = byStatus.get("BACKLOG")?.length ?? 0;

  const onDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const onDragEnd = async (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;

    const movingId = String(active.id);
    const overId = String(over.id);
    if (movingId === overId) return;

    // Drop на панель спринта (SPEC 7.3.1) — проверяется до соседей,
    // т.к. over.id = "sprint-drop" не матчится ни с колонкой, ни с карточкой.
    const overData = over.data.current as
      | { type?: string; sprintId?: string | null; sprintName?: string | null }
      | undefined;
    if (overData?.type === "sprint") {
      const moving = issues.find((issue) => issue.id === movingId);
      if (!moving) return;

      if (!overData.sprintId) {
        toast.push({
          tone: "error",
          title: "Нет активного спринта",
          description: "Создайте спринт и запустите его, чтобы добавлять в него задачи.",
        });
        return;
      }
      if (moving.sprintId === overData.sprintId) return;

      const sprintId = overData.sprintId;
      const sprintName = overData.sprintName ?? "";
      const snapshot = issues;
      setIssues((prev) =>
        prev.map((issue) =>
          issue.id === movingId
            ? { ...issue, sprintId, sprintName, sprintClosed: false }
            : issue,
        ),
      );
      setPreview((prev) =>
        prev && prev.id === movingId
          ? { ...prev, sprintId, sprintName, sprintClosed: false }
          : prev,
      );

      if (!online) {
        enqueueSprint({ issueKey: moving.key, sprintId });
        toast.push({
          tone: "info",
          title: "Сохранено офлайн",
          description: `${moving.key} → «${sprintName}» отправится при подключении`,
        });
        return;
      }

      const result = await actionSetIssueSprint(moving.key, sprintId);
      if (!result.ok) {
        setIssues(snapshot);
        toast.push({
          tone: "error",
          title: "Не удалось добавить в спринт",
          description: result.error,
        });
        return;
      }
      toast.push({
        tone: "success",
        title: `${moving.key} → «${sprintName}»`,
        description: "Задача добавлена в спринт",
      });
      router.refresh();
      return;
    }

    const drop = computeDropNeighbours(issues, movingId, overId);
    if (!drop) return;

    const moving = issues.find((issue) => issue.id === movingId);
    if (!moving) return;
    if (moving.status === drop.status && drop.beforeId === null && drop.afterId === null) return;

    const snapshot = issues;

    // Оптимистичное обновление: карточка переезжает сразу, откат при ошибке.
    setIssues((prev) => prev.map((issue) => (issue.id === movingId ? { ...issue, status: drop.status } : issue)));
    setPreview((prev) => (prev && prev.id === movingId ? { ...prev, status: drop.status } : prev));

    if (!online) {
      enqueueMove({
        issueKey: moving.key,
        status: drop.status,
        beforeId: drop.beforeId,
        afterId: drop.afterId,
      });
      toast.push({
        tone: "info",
        title: "Сохранено офлайн",
        description: `${moving.key}: ${STATUS_META[drop.status].title} — отправится при подключении`,
      });
      return;
    }

    const result = await actionMoveIssueToNeighbours(moving.key, drop.status, drop.beforeId, drop.afterId);

    if (!result.ok) {
      setIssues(snapshot);
      toast.push({
        tone: "error",
        title: "Не удалось перенести задачу",
        description: result.error,
      });
      return;
    }

    setIssues((prev) => prev.map((issue) => (issue.id === movingId ? result.data : issue)));
    toast.push({
      tone: "success",
      title: `${result.data.key}: ${STATUS_META[drop.status].title}`,
    });
    router.refresh();
  };

  const [confirmDigit, setConfirmDigit] = React.useState<IssueDto | null>(null);

  /** Перевод статуса с клавиш 1–5: оптимистично + откат при ошибке. */
  const moveByDigit = async (issue: IssueDto, status: IssueStatusCode) => {
    if (issue.status === status) return;
    const snapshot = issues;
    setIssues((prev) => prev.map((item) => (item.id === issue.id ? { ...item, status } : item)));
    setPreview((prev) => (prev && prev.id === issue.id ? { ...prev, status } : prev));

    if (!online) {
      enqueueMove({ issueKey: issue.key, status, beforeId: null, afterId: null });
      toast.push({
        tone: "info",
        title: "Сохранено офлайн",
        description: `${issue.key}: ${STATUS_META[status].title} — отправится при подключении`,
      });
      return;
    }

    const result = await actionMoveIssue(issue.key, status, issue.position + 1);
    if (!result.ok) {
      setIssues(snapshot);
      toast.push({ tone: "error", title: "Не удалось перевести", description: result.error });
      return;
    }
    toast.push({ tone: "success", title: `${issue.key}: ${STATUS_META[status].title}` });
    router.refresh();
  };

  // 1–5 меняют статус сфокусированной карточки (SPEC, этап 4).
  useHotkeys(
    Object.fromEntries(
      DIGIT_STATUSES.map((status, index) => [
        String(index + 1),
        () => {
          const active = document.activeElement;
          const card = active instanceof HTMLElement ? active.closest<HTMLElement>("[data-issue-key]") : null;
          const key = card?.dataset.issueKey;
          if (!key) return;
          const issue = issues.find((item) => item.key === key);
          if (!issue || issue.status === status) return;
          if (status === "DONE" && (issue.activeTimerStartedAt || issue.spentMin > 0)) {
            setConfirmDigit(issue);
            return;
          }
          void moveByDigit(issue, status);
        },
      ]),
    ),
  );

  const columns =
    issues.length === 0 && emptyState ? (
      <div className="flex min-w-0 flex-1 items-center justify-center px-4 py-6">{emptyState}</div>
    ) : (
      <>
        {/* Мобильная версия: колонки сворачиваются в список (SPEC, этап 4). */}
        <div className="scrollbar-slim flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4 lg:hidden">
          {sprintMode ? <BacklogToggle show={showBacklog} count={backlogCount} onToggle={() => setShowBacklog((v) => !v)} /> : null}
          {visibleStatuses.map((status) => {
            const list = byStatus.get(status) ?? [];
            const meta = STATUS_META[status];
            const columnTitle = status === "BACKLOG" && sprintMode ? "Отложено" : meta.short;
            return (
              <section key={status} aria-label={`Список «${status === "BACKLOG" && sprintMode ? "Отложено" : meta.title}», задач: ${list.length}`}>
                <header className="mb-2 flex items-center gap-2">
                  <span className={meta.dot ? `h-2 w-2 rounded-full ${meta.dot}` : ""} aria-hidden />
                  <h2 className="text-xs font-semibold uppercase tracking-wide">{columnTitle}</h2>
                  <span className="rounded bg-surface px-1.5 text-[11px] text-muted-foreground">
                    {list.length}
                  </span>
                </header>
                <div className="flex flex-col gap-2">
                  {list.length > 0 ? (
                    list.map((issue) => (
                      <IssueCard
                        key={issue.id}
                        issue={issue}
                        compact={compact}
                        onOpen={setPreview}
                      />
                    ))
                  ) : (
                    <p className="py-2 text-center text-xs text-muted-foreground">Пусто</p>
                  )}
                </div>
              </section>
            );
          })}
        </div>

        {/* Колонки на больших экранах; подсказка — пока есть что прокручивать. */}
        <div className="hidden min-h-0 min-w-0 flex-1 flex-col lg:flex">
          {sprintMode ? (
            <div className="flex items-center gap-3 border-b border-border bg-surface-2/60 px-4 py-1.5">
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground xl:hidden">
                <MoveHorizontal size={12} aria-hidden />
                Доска прокручивается вбок; панель спринта — справа.
              </p>
              <BacklogToggle
                show={showBacklog}
                count={backlogCount}
                onToggle={() => setShowBacklog((v) => !v)}
                className="ml-auto"
              />
            </div>
          ) : (
            <p className="flex items-center gap-1.5 border-b border-border bg-surface-2/60 px-4 py-1.5 text-[11px] text-muted-foreground xl:hidden">
              <MoveHorizontal size={12} aria-hidden />
              Доска прокручивается вбок; панель спринта — справа.
            </p>
          )}
          <div className="board-scroll flex h-full min-w-0 flex-1 gap-3 p-4">
            {visibleStatuses.map((status) => (
              <BoardColumn
                key={status}
                status={status}
                issues={byStatus.get(status) ?? []}
                wipLimit={wipLimit}
                compact={compact}
                onOpenIssue={setPreview}
                label={status === "BACKLOG" && sprintMode ? "Отложено" : undefined}
              />
            ))}
          </div>
        </div>
      </>
    );

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
        modifiers={[restrictToWindowEdges]}
      >
        <div className="flex h-full min-h-0 min-w-0 flex-1">
          {columns}
          {sprintPanel}
        </div>

        <DragOverlay dropAnimation={null}>
          {activeIssue ? (
            <IssueCard issue={activeIssue} compact overlay className="w-[260px]" />
          ) : null}
        </DragOverlay>
      </DndContext>

      <ConfirmDoneDialog
        open={confirmDigit !== null}
        issueKey={confirmDigit?.key ?? ""}
        spent={confirmDigit?.spentMin ?? 0}
        estimate={confirmDigit?.estimateMin ?? null}
        timerStartedAt={confirmDigit?.activeTimerStartedAt ?? null}
        onClose={() => setConfirmDigit(null)}
        onConfirm={async () => {
          if (confirmDigit) await moveByDigit(confirmDigit, "DONE");
        }}
      />

      <IssuePreview
        issue={preview}
        onClose={() => setPreview(null)}
        onChanged={(updated) => {
          setIssues((prev) => prev.map((issue) => (issue.id === updated.id ? updated : issue)));
          setPreview(updated);
        }}
        emptyHint={
          <EmptyState
            icon={Info}
            title="Выберите карточку"
            description="Нажмите на карточку, чтобы открыть быстрый просмотр с промптом, не покидая доску."
          />
        }
      />
    </>
  );
}

/**
 * Переключатель колонки «Отложено» (бэклог спринта), скрытой по умолчанию
 * (SPEC 7.3.1). Работает и на мобильной версии, и на десктопе.
 */
function BacklogToggle({
  show,
  count,
  onToggle,
  className,
}: {
  show: boolean;
  count: number;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={show}
      onClick={onToggle}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground",
        className,
      )}
    >
      <ChevronRight
        size={12}
        className={cn("transition-transform", show && "rotate-90")}
        aria-hidden
      />
      Отложено
      <span className="rounded bg-surface-2 px-1 text-[11px]">{count}</span>
    </button>
  );
}