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
import { restrictToParentElement } from "@dnd-kit/modifiers";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Info } from "lucide-react";
import { BOARD_STATUSES, STATUS_META, type IssueStatusCode } from "@/lib/constants";
import { useToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/ui/primitives";
import { BoardColumn } from "@/components/board/board-column";
import { IssueCard } from "@/components/board/issue-card";
import { IssuePreview } from "@/components/board/issue-preview";
import { actionMoveIssueToNeighbours } from "@/app/actions";
import { compareByPosition } from "@/lib/position";
import type { IssueDto } from "@/server/services/issues";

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
}: {
  initialIssues: IssueDto[];
  wipLimit?: number | null;
  compact?: boolean;
  emptyState?: React.ReactNode;
}) {
  const router = useRouter();
  const toast = useToast();
  const [issues, setIssues] = React.useState(initialIssues);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<IssueDto | null>(null);

  React.useEffect(() => {
    setIssues(initialIssues);
  }, [initialIssues]);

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

    const drop = computeDropNeighbours(issues, movingId, overId);
    if (!drop) return;

    const moving = issues.find((issue) => issue.id === movingId);
    if (!moving) return;
    if (moving.status === drop.status && drop.beforeId === null && drop.afterId === null) return;

    const snapshot = issues;

    // Оптимистичное обновление: карточка переезжает сразу, откат при ошибке.
    setIssues((prev) => prev.map((issue) => (issue.id === movingId ? { ...issue, status: drop.status } : issue)));
    setPreview((prev) => (prev && prev.id === movingId ? { ...prev, status: drop.status } : prev));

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

  if (issues.length === 0 && emptyState) {
    return <div className="px-4 py-6">{emptyState}</div>;
  }

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
        modifiers={[restrictToParentElement]}
      >
        <div className="board-scroll flex h-full min-h-0 gap-3 p-4">
          {BOARD_STATUSES.map((status) => (
            <BoardColumn
              key={status}
              status={status}
              issues={byStatus.get(status) ?? []}
              wipLimit={wipLimit}
              compact={compact}
              onOpenIssue={setPreview}
            />
          ))}
        </div>

        <DragOverlay dropAnimation={null}>
          {activeIssue ? (
            <IssueCard issue={activeIssue} compact overlay className="w-[260px]" />
          ) : null}
        </DragOverlay>
      </DndContext>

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