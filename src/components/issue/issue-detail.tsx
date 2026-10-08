"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Eye,
  FilePlus,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import {
  PRIORITY_META,
  STATUS_META,
  TYPE_META,
  type IssueStatusCode,
} from "@/lib/constants";
import { Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  MenuItem,
  MenuLabel,
} from "@/components/ui/popover";
import { MarkdownView } from "@/components/issue/markdown-view";
import { PromptBlock } from "@/components/issue/prompt-block";
import {
  DueDateInput,
  EstimateInput,
  LabelPicker,
  PrioritySelect,
  SprintSelect,
  StatusSelect,
  TypeSelect,
} from "@/components/issue/property-selects";
import { ConfirmDoneDialog } from "@/components/time/time-controls";
import {
  IssueTimePanel,
  type IssueTimePatch,
} from "@/components/time/issue-time-panel";
import { useToast } from "@/components/ui/toast";
import type { ExportFormat } from "@/lib/import-export";
import {
  actionDeleteIssue,
  actionGetPrompt,
  actionMoveIssue,
  actionUpdateIssue,
} from "@/app/actions";
import {
  actionCreateTemplateFromIssue,
  actionSetIssueSprint,
} from "@/app/actions/stage3";
import { cn, copyToClipboard, formatDateTime, formatMinutes } from "@/lib/utils";
import type { IssueDto } from "@/server/services/issues";
import type { SprintDto } from "@/server/services/sprints";
import type { TimeEntryDto } from "@/server/services/time-tracking";

export function IssueDetail({
  issue: initialIssue,
  labels,
  sprints,
  entries,
}: {
  issue: IssueDto;
  labels: { id: string; name: string; color: string }[];
  sprints: SprintDto[];
  entries: TimeEntryDto[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [issue, setIssue] = React.useState(initialIssue);
  const [title, setTitle] = React.useState(initialIssue.title);
  const [description, setDescription] = React.useState(initialIssue.description ?? "");
  const [dirty, setDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [prompt, setPrompt] = React.useState<string | null>(null);
  const [promptLoading, setPromptLoading] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [confirmDone, setConfirmDone] = React.useState(false);
  const [descPreview, setDescPreview] = React.useState(false);

  const apply = (next: IssueDto) => {
    setIssue(next);
    setTitle(next.title);
    setDescription(next.description ?? "");
    setDirty(false);
  };

  const save = async () => {
    setSaving(true);
    const result = await actionUpdateIssue(issue.key, {
      title: title.trim(),
      description: description.trim() === "" ? null : description,
    });
    setSaving(false);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Не сохранено", description: result.error });
      return;
    }
    apply(result.data);
    toast.push({ tone: "success", title: `${result.data.key} сохранена` });
    router.refresh();
  };

  const patch = async (
    partial: Parameters<typeof actionUpdateIssue>[1],
    message: string,
  ) => {
    const result = await actionUpdateIssue(issue.key, partial);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Не удалось применить", description: result.error });
      return;
    }
    setIssue(result.data);
    toast.push({ tone: "success", title: message });
    router.refresh();
  };

  const moveTo = async (status: IssueStatusCode) => {
    const result = await actionMoveIssue(issue.key, status, issue.position + 1);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Перевод не выполнен", description: result.error });
      return;
    }
    setIssue(result.data);
    toast.push({ tone: "success", title: `Статус: ${STATUS_META[status].title}` });
    router.refresh();
  };

  const statusChange = async (status: IssueStatusCode) => {
    // Критерий 7.3: перевод в DONE предлагает подтвердить фактическое время.
    if (status === "DONE" && (issue.activeTimerStartedAt || issue.spentMin > 0)) {
      setConfirmDone(true);
      return;
    }
    await moveTo(status);
  };

  const applyTimePatch = (patch: IssueTimePatch) => {
    setIssue((prev) => ({
      ...prev,
      spentMin: Math.max(0, prev.spentMin + (patch.spentDelta ?? 0)),
      ...(patch.activeTimerStartedAt !== undefined
        ? { activeTimerStartedAt: patch.activeTimerStartedAt }
        : {}),
    }));
  };

  const sprintChange = async (sprintId: string | null) => {
    const result = await actionSetIssueSprint(issue.key, sprintId);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Спринт не изменён", description: result.error });
      return;
    }
    const target = sprintId ? (sprints.find((item) => item.id === sprintId) ?? null) : null;
    setIssue((prev) => ({
      ...prev,
      sprintId,
      sprintName: target?.name ?? null,
      sprintClosed: target?.state === "closed",
    }));
    toast.push({
      tone: "success",
      title: sprintId ? `Спринт: ${target?.name ?? ""}` : "Убрано из спринта",
    });
    router.refresh();
  };

  const saveAsTemplate = async () => {
    const result = await actionCreateTemplateFromIssue(issue.key);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Шаблон не создан", description: result.error });
      return;
    }
    toast.push({
      tone: "success",
      title: `Шаблон «${result.data.title}» создан`,
      description: "Доступен в настройках и при быстром добавлении (кнопка «Шаблоны»).",
    });
  };

  const loadPrompt = React.useCallback(async () => {
    setPromptLoading(true);
    const result = await actionGetPrompt(issue.key);
    setPromptLoading(false);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Промпт недоступен", description: result.error });
      return;
    }
    setPrompt(result.data.prompt);
  }, [issue.key, toast]);

  const copyPrompt = async () => {
    if (!prompt) return;
    const ok = await copyToClipboard(prompt);
    toast.push({
      tone: ok ? "success" : "error",
      title: ok ? "Промпт скопирован" : "Не удалось скопировать",
      description: ok ? "Вставьте его в ИИ-агента" : "Разрешите доступ к буферу обмена",
    });
    if (!ok) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadPrompt = () => {
    if (!prompt) return;
    const blob = new Blob([prompt], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${issue.key}-prompt.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  /** Выгрузка задачи файлом (SPEC 7.2.5): json/md/csv. */
  const exportIssue = (format: ExportFormat) => {
    window.location.assign(`/api/v1/export?format=${format}&issue=${issue.key}`);
  };

  const remove = async () => {
    const confirmed = window.confirm(`Удалить ${issue.key}? Действие необратимо.`);
    if (!confirmed) return;
    const result = await actionDeleteIssue(issue.key);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Не удалось удалить", description: result.error });
      return;
    }
    toast.push({ tone: "success", title: `${issue.key} удалена` });
    router.push(`/projects/${issue.projectKey}`);
  };

  const toggleChecklistItem = async (itemId: string, done: boolean) => {
    const next = issue.checklist.map((item) => (item.id === itemId ? { ...item, done } : item));
    const result = await actionUpdateIssue(issue.key, {
      checklist: next.map((item, index) => ({ text: item.text, done: item.done, position: (index + 1) * 1000 })),
    });
    if (!result.ok) {
      toast.push({ tone: "error", title: "Чеклист не обновлён", description: result.error });
      return;
    }
    setIssue(result.data);
    void done;
    router.refresh();
  };

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (dirty) void save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const selectedLabels = labels.filter((label) => issue.labels.some((item) => item.id === label.id));

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 pb-16">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={`/projects/${issue.projectKey}`}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft size={14} aria-hidden />
          {issue.projectKey}
        </Link>
        <span className="text-muted-foreground" aria-hidden>
          /
        </span>
        <span className="font-mono text-sm font-medium">{issue.key}</span>
        <span className={`text-xs ${TYPE_META[issue.type].accent}`}>{TYPE_META[issue.type].title}</span>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => void saveAsTemplate()}>
            <FilePlus size={13} />
            Сохранить как шаблон
          </Button>
          <Button variant="ghost" size="sm" onClick={downloadPrompt} disabled={!prompt}>
            <Download size={13} />
            Скачать .md
          </Button>
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm">
                <Download size={13} />
                Экспорт
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end">
              <MenuLabel>Выгрузить задачу</MenuLabel>
              <MenuItem onClick={() => exportIssue("json")}>JSON — полный перенос</MenuItem>
              <MenuItem onClick={() => exportIssue("md")}>Markdown — чек-лист</MenuItem>
              <MenuItem onClick={() => exportIssue("csv")}>CSV — таблица</MenuItem>
            </PopoverContent>
          </Popover>
          <Button variant="danger" size="sm" onClick={remove}>
            <Trash2 size={13} />
            Удалить
          </Button>
        </div>
      </div>

      <Input
        value={title}
        onChange={(event) => {
          setTitle(event.target.value);
          setDirty(true);
        }}
        placeholder="Название задачи"
        aria-label="Название задачи"
        className="h-10 text-lg font-semibold"
      />

      <div className="flex flex-wrap items-center gap-2">
        <StatusSelect value={issue.status} onChange={(status) => void statusChange(status)} />
        <TypeSelect
          value={issue.type}
          onChange={(type) => void patch({ type }, `Тип: ${TYPE_META[type].title}`)}
        />
        <PrioritySelect
          value={issue.priority}
          onChange={(priority) => void patch({ priority }, `Приоритет: ${PRIORITY_META[priority].title}`)}
        />
        <DueDateInput
          value={issue.dueDate}
          onChange={(date) => void patch({ dueDate: date }, date ? `Дедлайн: ${date}` : "Дедлайн сброшен")}
        />
        <EstimateInput
          value={issue.estimateMin}
          onChange={(estimateMin) =>
            void patch({ estimateMin }, estimateMin ? `Оценка: ${estimateMin} мин` : "Оценка сброшена")
          }
        />
        <LabelPicker
          labels={labels}
          selected={selectedLabels}
          onChange={(next) =>
            void patch(
              { labels: next.map((label) => label.name) },
              "Метки обновлены",
            )
          }
        />
        <SprintSelect
          sprints={sprints}
          value={issue.sprintId}
          sprintName={issue.sprintName}
          disabled={issue.sprintClosed}
          onChange={(sprintId) => void sprintChange(sprintId)}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <section className="flex min-w-0 flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold">Описание</span>
            <span className="text-[11px] text-muted-foreground">Markdown</span>
            <div
              className="ml-auto flex overflow-hidden rounded-md border border-border"
              role="group"
              aria-label="Режим редактора описания"
            >
              <button
                type="button"
                aria-pressed={!descPreview}
                onClick={() => setDescPreview(false)}
                className={cn(
                  "flex items-center gap-1 px-2 py-1 text-[11px] transition-colors",
                  !descPreview ? "bg-surface-2 font-medium" : "text-muted-foreground hover:bg-surface-2",
                )}
              >
                <Pencil size={11} aria-hidden />
                Правка
              </button>
              <button
                type="button"
                aria-pressed={descPreview}
                onClick={() => setDescPreview(true)}
                className={cn(
                  "flex items-center gap-1 border-l border-border px-2 py-1 text-[11px] transition-colors",
                  descPreview ? "bg-surface-2 font-medium" : "text-muted-foreground hover:bg-surface-2",
                )}
              >
                <Eye size={11} aria-hidden />
                Предпросмотр
              </button>
            </div>
          </div>

          {descPreview ? (
            <div
              className="min-h-[220px] rounded-lg border border-border bg-surface p-3"
              onDoubleClick={() => setDescPreview(false)}
              title="Двойной клик — вернуться к правке"
            >
              {description.trim().length > 0 ? (
                <MarkdownView source={description} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Описание пустое — переключитесь на «Правка», чтобы написать его.
                </p>
              )}
            </div>
          ) : (
            <textarea
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                setDirty(true);
              }}
              placeholder="Опишите задачу: Markdown поддерживается, Ctrl+Enter — сохранить."
              aria-label="Описание задачи"
              className="min-h-[220px] w-full resize-y rounded-lg border border-border bg-surface p-3 font-mono text-[13px] leading-relaxed outline-none focus:border-accent"
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && dirty) {
                  event.preventDefault();
                  void save();
                }
              }}
            />
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" onClick={save} disabled={!dirty || saving}>
              <Save size={13} />
              {saving ? "Сохраняю…" : "Сохранить"}
            </Button>
            {dirty ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setTitle(issue.title);
                  setDescription(issue.description ?? "");
                  setDirty(false);
                }}
              >
                <X size={13} />
                Отменить
              </Button>
            ) : null}
            <span className="ml-auto text-xs text-muted-foreground">
              {issue.checklist.filter((item) => item.done).length}/{issue.checklist.length} пунктов ·{" "}
              {formatMinutes(issue.estimateMin)}
            </span>
          </div>

          <Checklist
            items={issue.checklist}
            onToggle={toggleChecklistItem}
            onAdd={async (text) => {
              const next = [
                ...issue.checklist.map((item, index) => ({
                  text: item.text,
                  done: item.done,
                  position: (index + 1) * 1000,
                })),
                { text, done: false, position: (issue.checklist.length + 1) * 1000 },
              ];
              const result = await actionUpdateIssue(issue.key, { checklist: next });
              if (!result.ok) {
                toast.push({ tone: "error", title: "Пункт не добавлен", description: result.error });
                return;
              }
              setIssue(result.data);
              router.refresh();
            }}
            onRemove={async (itemId) => {
              const next = issue.checklist
                .filter((item) => item.id !== itemId)
                .map((item, index) => ({ text: item.text, done: item.done, position: (index + 1) * 1000 }));
              const result = await actionUpdateIssue(issue.key, { checklist: next });
              if (!result.ok) {
                toast.push({ tone: "error", title: "Пункт не удалён", description: result.error });
                return;
              }
              setIssue(result.data);
              router.refresh();
            }}
          />

          <IssueTimePanel
            issueKey={issue.key}
            spent={issue.spentMin}
            estimate={issue.estimateMin}
            timerStartedAt={issue.activeTimerStartedAt}
            entries={entries}
            onIssueChange={applyTimePatch}
          />
        </section>

        <aside className="flex flex-col gap-3">
          <PromptBlock
            prompt={prompt}
            loading={promptLoading}
            copied={copied}
            issueKey={issue.key}
            onCopy={copyPrompt}
          />

          {prompt === null && !promptLoading ? (
            <Button variant="outline" size="sm" onClick={loadPrompt}>
              <Copy size={13} />
              Собрать промпт
            </Button>
          ) : null}

          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface p-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Создана</dt>
              <dd className="text-xs">{formatDateTime(issue.createdAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Обновлена</dt>
              <dd className="text-xs">{formatDateTime(issue.updatedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Начата</dt>
              <dd className="text-xs">{issue.startedAt ? formatDateTime(issue.startedAt) : "—"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Завершена</dt>
              <dd className="text-xs">{issue.completedAt ? formatDateTime(issue.completedAt) : "—"}</dd>
            </div>
          </dl>

          {issue.labels.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {issue.labels.map((label) => (
                <Badge key={label.id} color={label.color}>
                  {label.name}
                </Badge>
              ))}
            </div>
          ) : null}

          <section className="rounded-lg border border-border bg-surface p-3">
            <h3 className="mb-1.5 text-xs font-semibold">Превью черновика</h3>
            {description.trim().length > 0 ? (
              <MarkdownView source={description} className="max-h-64 overflow-auto" />
            ) : (
              <p className="text-xs text-muted-foreground">Описание пустое — превью появится здесь.</p>
            )}
          </section>
        </aside>
      </div>

      <ConfirmDoneDialog
        open={confirmDone}
        issueKey={issue.key}
        spent={issue.spentMin}
        estimate={issue.estimateMin}
        timerStartedAt={issue.activeTimerStartedAt}
        onClose={() => setConfirmDone(false)}
        onConfirm={async () => {
          await moveTo("DONE");
        }}
      />
    </div>
  );
}

function Checklist({
  items,
  onToggle,
  onAdd,
  onRemove,
}: {
  items: { id: string; text: string; done: boolean }[];
  onToggle: (id: string, done: boolean) => void | Promise<void>;
  onAdd: (text: string) => void | Promise<void>;
  onRemove: (id: string) => void | Promise<void>;
}) {
  const [draft, setDraft] = React.useState("");
  const done = items.filter((item) => item.done).length;

  return (
    <section className="rounded-lg border border-border bg-surface p-3">
      <header className="mb-2 flex items-center gap-2">
        <h3 className="text-xs font-semibold">Чеклист</h3>
        <span className="text-xs text-muted-foreground">
          {done}/{items.length}
        </span>
        {items.length > 0 ? (
          <div className="ml-2 h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2" role="presentation">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${items.length === 0 ? 0 : (done / items.length) * 100}%` }}
            />
          </div>
        ) : null}
      </header>

      <ul className="flex flex-col gap-1">
        {items.map((item) => (
          <li key={item.id} className="group flex items-center gap-2 text-sm">
            <button
              type="button"
              onClick={() => void onToggle(item.id, !item.done)}
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-border hover:border-accent"
              aria-pressed={item.done}
              aria-label={item.done ? "Снять отметку" : "Отметить выполненным"}
            >
              {item.done ? <Check size={12} className="text-accent" aria-hidden /> : null}
            </button>
            <span className={item.done ? "flex-1 text-muted-foreground line-through" : "flex-1"}>
              {item.text}
            </span>
            <button
              type="button"
              onClick={() => void onRemove(item.id)}
              className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:text-danger focus:opacity-100 group-hover:opacity-100"
              aria-label="Удалить пункт"
            >
              <X size={12} />
            </button>
          </li>
        ))}
      </ul>

      <form
        className="mt-2 flex items-center gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          const text = draft.trim();
          if (!text) return;
          setDraft("");
          void onAdd(text);
        }}
      >
        <Plus size={13} className="text-muted-foreground" aria-hidden />
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Добавить пункт чеклиста"
          aria-label="Новый пункт чеклиста"
          className="h-8"
        />
      </form>
    </section>
  );
}