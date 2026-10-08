"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Copy,
  Download,
  Sparkles,
  X,
} from "lucide-react";
import {
  PRIORITY_META,
  STATUS_META,
  TYPE_META,
  type IssueStatusCode,
} from "@/lib/constants";
import { cn, copyToClipboard, formatDueDate, formatMinutes, plainPreview } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { MarkdownView } from "@/components/issue/markdown-view";
import { PromptBlock } from "@/components/issue/prompt-block";
import { StatusSelect } from "@/components/issue/property-selects";
import { ConfirmDoneDialog } from "@/components/time/time-controls";
import { actionGetPrompt, actionUpdateIssue } from "@/app/actions";
import type { IssueDto } from "@/server/services/issues";

/**
 * Боковая панель-превью карточки (SPEC 7.1.4).
 * Ключевое отличие от Jira: доска не теряется при просмотре задачи.
 */
export function IssuePreview({
  issue,
  onClose,
  onChanged,
  emptyHint,
}: {
  issue: IssueDto | null;
  onClose: () => void;
  onChanged: (issue: IssueDto) => void;
  emptyHint?: React.ReactNode;
}) {
  const router = useRouter();
  const toast = useToast();
  const [prompt, setPrompt] = React.useState<string | null>(null);
  const [loadingPrompt, setLoadingPrompt] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [confirmDone, setConfirmDone] = React.useState(false);

  const issueKey = issue?.key ?? null;

  React.useEffect(() => {
    if (!issueKey) return;
    let cancelled = false;
    setLoadingPrompt(true);
    setPrompt(null);

    void actionGetPrompt(issueKey).then((result) => {
      if (cancelled) return;
      setLoadingPrompt(false);
      if (result.ok) setPrompt(result.data.prompt);
    });

    return () => {
      cancelled = true;
    };
  }, [issueKey]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && issue) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [issue, onClose]);

  const copyPrompt = async () => {
    if (!prompt) return;
    const okCopy = await copyToClipboard(prompt);
    setCopied(okCopy);
    setTimeout(() => setCopied(false), 2000);
    toast.push({
      tone: okCopy ? "success" : "error",
      title: okCopy ? "Промпт скопирован" : "Не удалось скопировать",
      description: okCopy ? "Вставьте его в ИИ-агента." : "Скопируйте текст вручную из блока ниже.",
    });
  };

  const moveTo = async (status: IssueStatusCode) => {
    if (!issue) return;
    const result = await actionUpdateIssue(issue.key, { status });
    if (!result.ok) {
      toast.push({ tone: "error", title: "Статус не изменён", description: result.error });
      return;
    }
    onChanged(result.data);
    toast.push({ tone: "success", title: `Статус: ${STATUS_META[status].title}` });
    router.refresh();
  };

  const statusChange = async (status: IssueStatusCode) => {
    if (!issue) return;
    // Перевод в DONE предлагает подтвердить фактическое время (SPEC 7.3.2).
    if (status === "DONE" && (issue.activeTimerStartedAt || issue.spentMin > 0)) {
      setConfirmDone(true);
      return;
    }
    await moveTo(status);
  };

  if (!issue) {
    return (
      <div className="hidden w-[360px] shrink-0 border-l border-border bg-surface p-4 xl:block">
        {emptyHint ?? (
          <EmptyState
            title="Карточка не выбрана"
            description="Нажмите на карточку, чтобы открыть быстрый просмотр."
          />
        )}
      </div>
    );
  }

  return (
    <aside
      className="fixed inset-0 z-40 flex flex-col bg-surface xl:static xl:z-auto xl:w-[380px] xl:shrink-0 xl:border-l xl:border-border"
      aria-label={`Предпросмотр задачи ${issue.key}`}
    >
      <header className="flex items-start gap-2 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={async () => {
              await copyToClipboard(issue.key);
              toast.push({ tone: "info", title: `Ключ ${issue.key} скопирован` });
            }}
            className="font-mono text-xs text-muted-foreground hover:text-foreground hover:underline"
            title="Скопировать ключ"
          >
            {issue.key}
          </button>
          <h2 className="mt-0.5 text-sm font-semibold leading-snug">{issue.title}</h2>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Закрыть предпросмотр">
          <X size={16} />
        </Button>
      </header>

      <div className="scrollbar-slim flex-1 space-y-4 overflow-y-auto px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusSelect
            value={issue.status}
            onChange={(status) => void statusChange(status)}
          />
          <Badge className={cn("border-current", PRIORITY_META[issue.priority].text)}>
            {PRIORITY_META[issue.priority].title}
          </Badge>
          <Badge>{TYPE_META[issue.type].title}</Badge>
        </div>

        <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
          <Meta label="Проект" value={issue.projectKey} />
          <Meta label="Дедлайн" value={issue.dueDate ? formatDueDate(issue.dueDate) : "—"} />
          <Meta label="Оценка" value={formatMinutes(issue.estimateMin)} />
          <Meta label="Обновлено" value={formatDueDate(issue.updatedAt)} />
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

        <section>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Описание
          </h3>
          {issue.description ? (
            <MarkdownView source={plainPreview(issue.description, 100000)} className="max-h-64 overflow-y-auto scrollbar-slim text-sm" />
          ) : (
            <p className="text-sm text-muted-foreground">Описание не заполнено.</p>
          )}
        </section>

        {issue.checklist.length > 0 ? (
          <section>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Чеклист
            </h3>
            <ul className="space-y-1 text-sm">
              {issue.checklist.map((item) => (
                <li key={item.id} className="flex items-start gap-1.5">
                  <span aria-hidden>{item.done ? "☑" : "☐"}</span>
                  <span className={cn(item.done && "text-muted-foreground line-through")}>{item.text}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <PromptBlock
          prompt={prompt}
          loading={loadingPrompt}
          copied={copied}
          issueKey={issue.key}
          onCopy={copyPrompt}
        />
      </div>

      <footer className="flex items-center gap-2 border-t border-border px-4 py-3">
        <Button variant="ghost" size="sm" onClick={copyPrompt} disabled={!prompt || loadingPrompt}>
          {copied ? <Copy size={14} /> : <Sparkles size={14} />}
          {copied ? "Скопировано" : "Скопировать промпт"}
        </Button>
        <a
          href={`/api/v1/issues/${issue.key}/prompt.md?download=1`}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-surface-2 hover:text-foreground"
        >
          <Download size={13} aria-hidden />
          .md
        </a>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          onClick={() => {
            onClose();
            router.push(`/tasks/${issue.key}`);
          }}
        >
          Открыть
          <ArrowRight size={14} />
        </Button>
      </footer>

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
    </aside>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium">{value}</dd>
    </div>
  );
}




