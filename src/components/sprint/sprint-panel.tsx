"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useDroppable } from "@dnd-kit/core";
import { Flag, Plus, RotateCcw, Play, CheckCircle2, Inbox } from "lucide-react";
import { cn, formatMinutes, todayISODate } from "@/lib/utils";
import { toISODate } from "@/lib/quick-add";
import {
  CLOSE_DECISIONS,
  CLOSE_DECISION_TITLES,
  type CloseDecision,
} from "@/lib/sprints";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Textarea, Field } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/primitives";
import {
  actionCloseSprint,
  actionCreateSprint,
  actionReopenSprint,
  actionStartSprint,
} from "@/app/actions/stage3";
import type { SprintDto } from "@/server/services/sprints";

const STATE_BADGE: Record<SprintDto["state"], { label: string; className: string }> = {
  planned: { label: "план", className: "bg-surface-2 text-muted-foreground" },
  active: { label: "идёт", className: "bg-accent/15 text-accent" },
  closed: { label: "закрыт", className: "bg-border text-muted-foreground" },
};

/**
 * Панель спринта справа от доски (SPEC 7.3.1): drop-таргет для набора в
 * спринт, статистика активного спринта, запуск планового и переоткрытие
 * закрытого, создание нового спринта.
 */
export function SprintPanel({
  sprints,
  projectId,
}: {
  sprints: SprintDto[];
  projectId: string;
}) {
  const router = useRouter();
  const toast = useToast();

  const active = sprints.find((sprint) => sprint.state === "active") ?? null;
  const planned = sprints.filter((sprint) => sprint.state === "planned");
  const closed = sprints.filter((sprint) => sprint.state === "closed");

  const { setNodeRef, isOver } = useDroppable({
    id: "sprint-drop",
    data: { type: "sprint", sprintId: active?.id ?? null, sprintName: active?.name ?? null },
  });

  const [createOpen, setCreateOpen] = React.useState(false);
  const [closing, setClosing] = React.useState<SprintDto | null>(null);
  const [reopening, setReopening] = React.useState<SprintDto | null>(null);
  const [pending, setPending] = React.useState(false);

  const refresh = () => router.refresh();

  const startSprint = async (id: string) => {
    setPending(true);
    const result = await actionStartSprint(id);
    setPending(false);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Спринт не запущен", description: result.error });
      return;
    }
    toast.push({ tone: "success", title: `Спринт «${result.data.name}» запущен` });
    refresh();
  };

  const reopenSprint = async (sprint: SprintDto) => {
    if (
      !window.confirm(
        `Переоткрыть спринт «${sprint.name}»? Задачи спринта снова станут редактируемыми.`,
      )
    ) {
      return;
    }
    setPending(true);
    const result = await actionReopenSprint(sprint.id);
    setPending(false);
    setReopening(null);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Спринт не переоткрыт", description: result.error });
      return;
    }
    toast.push({ tone: "success", title: `Спринт «${result.data.name}» переоткрыт` });
    refresh();
  };

  return (
    <aside
      aria-label="Спринт"
      className="hidden w-72 shrink-0 flex-col gap-3 overflow-y-auto border-l border-border bg-surface p-3 lg:flex"
    >
      <header className="flex items-center gap-2">
        <Flag size={14} className="text-accent" aria-hidden />
        <h2 className="text-xs font-semibold uppercase tracking-wide">Спринт</h2>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          onClick={() => setCreateOpen(true)}
        >
          <Plus size={13} aria-hidden />
          Новый
        </Button>
      </header>

      <div
        ref={setNodeRef}
        className={cn(
          "flex min-h-[120px] flex-col gap-3 rounded-lg border border-dashed border-border p-3 transition-colors",
          isOver && "drop-target border-accent",
        )}
      >
        {active ? (
          <ActiveSprint
            sprint={active}
            pending={pending}
            onClose={() => setClosing(active)}
          />
        ) : (
          <div className="flex flex-col items-center gap-1 py-2 text-center">
            <Inbox size={18} className="text-muted-foreground" aria-hidden />
            <p className="text-xs font-medium">Нет активного спринта</p>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Создайте спринт и запустите его — затем перетаскивайте сюда карточки.
            </p>
          </div>
        )}
      </div>

      {planned.length > 0 ? (
        <section className="flex flex-col gap-2" aria-label="Запланированные спринты">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Запланированы
          </h3>
          {planned.map((sprint) => (
            <div
              key={sprint.id}
              className="flex items-start gap-2 rounded-lg border border-border bg-surface-2/50 p-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={sprint.name}>
                  {sprint.name}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {new Date(sprint.startsAt).toLocaleDateString("ru-RU")} —{" "}
                  {new Date(sprint.endsAt).toLocaleDateString("ru-RU")}
                </p>
              </div>
              <Button
                size="sm"
                variant="primary"
                disabled={pending || Boolean(active)}
                title={active ? "Сначала завершите активный спринт" : "Запустить спринт"}
                onClick={() => void startSprint(sprint.id)}
              >
                <Play size={13} aria-hidden />
                Старт
              </Button>
            </div>
          ))}
        </section>
      ) : null}

      {closed.length > 0 ? (
        <section className="flex flex-col gap-2" aria-label="Закрытые спринты">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Закрыты
          </h3>
          {closed.map((sprint) => (
            <div
              key={sprint.id}
              className="flex items-start gap-2 rounded-lg border border-border bg-surface-2/30 p-2.5 opacity-80"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={sprint.name}>
                  {sprint.name}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {sprint.doneCount}/{sprint.issueCount} задач ·{" "}
                  {formatMinutes(sprint.spentMin)}
                </p>
              </div>
              <Button
                size="sm"
                variant="ghost"
                disabled={pending}
                title="Переоткрыть спринт"
                onClick={() => setReopening(sprint)}
              >
                <RotateCcw size={13} aria-hidden />
                Переоткрыть
              </Button>
            </div>
          ))}
        </section>
      ) : null}

      <CreateSprintDialog
        open={createOpen}
        projectId={projectId}
        onClose={() => setCreateOpen(false)}
        onCreated={refresh}
      />

      {closing ? (
        <CloseSprintDialog
          sprint={closing}
          sprints={sprints}
          pending={pending}
          onClose={() => setClosing(null)}
          onSubmit={async (decision) => {
            // Статистику фиксируем до закрытия: BACKLOG меняет счётчики.
            const stats = `${closing.issueCount} задач · выполнено ${closing.doneCount} · открыто ${closing.openCount} · ${formatMinutes(closing.spentMin)}`;
            setPending(true);
            const result = await actionCloseSprint(closing.id, { decision });
            setPending(false);
            if (!result.ok) {
              toast.push({
                tone: "error",
                title: "Спринт не закрыт",
                description: result.error,
              });
              return;
            }
            setClosing(null);
            toast.push({
              tone: "success",
              title: `Спринт «${result.data.name}» закрыт`,
              description: stats,
            });
            refresh();
          }}
        />
      ) : null}

      {reopening ? (
        <ReopenSprintDialog
          sprint={reopening}
          pending={pending}
          onClose={() => setReopening(null)}
          onConfirm={() => void reopenSprint(reopening)}
        />
      ) : null}
    </aside>
  );
}

function ActiveSprint({
  sprint,
  pending,
  onClose,
}: {
  sprint: SprintDto;
  pending: boolean;
  onClose: () => void;
}) {
  const donePct =
    sprint.issueCount > 0 ? Math.round((sprint.doneCount / sprint.issueCount) * 100) : 0;

  return (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold" title={sprint.name}>
            {sprint.name}
          </p>
          {sprint.goal ? (
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground" title={sprint.goal}>
              {sprint.goal}
            </p>
          ) : null}
        </div>
        <Badge className={STATE_BADGE.active.className}>{STATE_BADGE.active.label}</Badge>
      </div>

      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span>
          {sprint.doneCount}/{sprint.issueCount} задач
        </span>
        <span>{formatMinutes(sprint.spentMin)}</span>
      </div>

      <div
        className="h-1.5 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuenow={donePct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Прогресс спринта"
      >
        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${donePct}%` }} />
      </div>

      <p className="text-[11px] text-muted-foreground">
        {new Date(sprint.startsAt).toLocaleDateString("ru-RU")} —{" "}
        {new Date(sprint.endsAt).toLocaleDateString("ru-RU")}
        {sprint.openCount > 0 ? ` · открыто ${sprint.openCount}` : ""}
      </p>

      <Button size="sm" variant="outline" className="w-full" disabled={pending} onClick={onClose}>
        <CheckCircle2 size={13} aria-hidden />
        Завершить
      </Button>

      <p className="text-center text-[11px] text-muted-foreground">
        Перетащите карточку сюда, чтобы добавить в спринт
      </p>
    </>
  );
}

function CreateSprintDialog({
  open,
  projectId,
  onClose,
  onCreated,
}: {
  open: boolean;
  projectId: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = React.useState("");
  const [goal, setGoal] = React.useState("");
  const [startsAt, setStartsAt] = React.useState(todayISODate());
  const [endsAt, setEndsAt] = React.useState("");
  const [pending, setPending] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setName("");
    setGoal("");
    setStartsAt(todayISODate());
    const end = new Date();
    end.setDate(end.getDate() + 14);
    setEndsAt(toISODate(end));
  }, [open]);

  const submit = async () => {
    if (name.trim().length === 0) {
      toast.push({ tone: "error", title: "Укажите название спринта" });
      return;
    }
    if (new Date(endsAt).getTime() <= new Date(startsAt).getTime()) {
      toast.push({
        tone: "error",
        title: "Дата окончания должна быть позже даты начала",
      });
      return;
    }
    setPending(true);
    const result = await actionCreateSprint({ projectId, name, goal, startsAt, endsAt });
    setPending(false);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Спринт не создан", description: result.error });
      return;
    }
    toast.push({ tone: "success", title: `Спринт «${result.data.name}» создан` });
    onClose();
    onCreated();
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        title="Новый спринт"
        description="Спринт ограничивает горизонт: старт фиксирует снимок задач, закрытие — итоговую статистику."
        footer={
          <>
            <Button variant="ghost" onClick={onClose} disabled={pending}>
              Отмена
            </Button>
            <Button variant="primary" onClick={() => void submit()} disabled={pending}>
              {pending ? "Создаю…" : "Создать"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Название" htmlFor="sprint-name" required>
            <Input
              id="sprint-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Спринт 12"
              maxLength={100}
              autoFocus
            />
          </Field>
          <Field label="Цель" htmlFor="sprint-goal">
            <Textarea
              id="sprint-goal"
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
              placeholder="Что должно быть достигнуто к концу спринта"
              rows={2}
              maxLength={500}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Начало" htmlFor="sprint-starts">
              <Input
                id="sprint-starts"
                type="date"
                value={startsAt}
                onChange={(event) => setStartsAt(event.target.value)}
              />
            </Field>
            <Field label="Окончание" htmlFor="sprint-ends">
              <Input
                id="sprint-ends"
                type="date"
                value={endsAt}
                onChange={(event) => setEndsAt(event.target.value)}
              />
            </Field>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CloseSprintDialog({
  sprint,
  sprints,
  pending,
  onClose,
  onSubmit,
}: {
  sprint: SprintDto;
  sprints: SprintDto[];
  pending: boolean;
  onClose: () => void;
  onSubmit: (decision: CloseDecision) => void;
}) {
  const hasNext = sprints.some(
    (other) =>
      other.id !== sprint.id && other.state !== "closed" && other.state === "planned",
  );
  const [decision, setDecision] = React.useState<CloseDecision | null>(
    sprint.openCount > 0 ? null : "KEEP",
  );

  const needDecision = sprint.openCount > 0;

  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
    >
      <DialogContent
        title={`Завершить «${sprint.name}»`}
        description={`Задач: ${sprint.issueCount}, выполнено: ${sprint.doneCount}, открыто: ${sprint.openCount}, затрачено: ${formatMinutes(sprint.spentMin)}.`}
        footer={
          <>
            <Button variant="ghost" onClick={onClose} disabled={pending}>
              Отмена
            </Button>
            <Button
              variant="primary"
              disabled={pending || (needDecision && !decision)}
              onClick={() => decision && onSubmit(decision)}
            >
              {pending ? "Закрываю…" : "Завершить"}
            </Button>
          </>
        }
      >
        {needDecision ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">
              Что сделать с {sprint.openCount} незакрытыми задачами?
            </legend>
            {CLOSE_DECISIONS.map((item) => {
              const disabled = item === "NEXT_SPRINT" && !hasNext;
              return (
                <label
                  key={item}
                  className={cn(
                    "flex cursor-pointer items-start gap-2 rounded-md border border-border p-2.5 transition-colors hover:bg-surface-2",
                    decision === item && "border-accent bg-accent/5",
                    disabled && "cursor-not-allowed opacity-50",
                  )}
                >
                  <input
                    type="radio"
                    name="close-decision"
                    value={item}
                    checked={decision === item}
                    disabled={disabled}
                    onChange={() => setDecision(item)}
                    className="mt-0.5 accent-[var(--color-accent,#6366f1)]"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm">{CLOSE_DECISION_TITLES[item]}</span>
                    {disabled ? (
                      <span className="block text-[11px] text-muted-foreground">
                        Нет запланированного следующего спринта
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </fieldset>
        ) : (
          <p className="text-sm text-muted-foreground">
            Все задачи спринта закрыты — статистика будет сохранена в спринте.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReopenSprintDialog({
  sprint,
  pending,
  onClose,
  onConfirm,
}: {
  sprint: SprintDto;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        title={`Переоткрыть «${sprint.name}»?`}
        description="Спринт снова станет активным: задачи вернутся в редактируемый режим, статистика закрытия сохранится до следующего закрытия."
        footer={
          <>
            <Button variant="ghost" onClick={onClose} disabled={pending}>
              Отмена
            </Button>
            <Button variant="primary" onClick={onConfirm} disabled={pending}>
              {pending ? "Переоткрываю…" : "Переоткрыть"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          Задачи спринта снова можно будет редактировать и переносить по колонкам.
        </p>
      </DialogContent>
    </Dialog>
  );
}
