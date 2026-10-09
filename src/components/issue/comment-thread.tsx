"use client";

import * as React from "react";
import { useActionState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { actionAddComment, actionDeleteComment, type ActionResult } from "@/app/actions";
import { useOfflineQueue } from "@/components/offline/offline-provider";
import { useToast } from "@/components/ui/toast";
import { Trash2, Send } from "lucide-react";

type Comment = {
  id: string;
  issueId: string;
  author: string;
  body: string;
  createdAt: Date;
};

type Props = {
  issueKey: string;
  comments: Comment[];
};

export function CommentThread({ issueKey, comments }: Props) {
  const { online, enqueueComment } = useOfflineQueue();
  const toast = useToast();

  const [addState, addAction, addPending] = useActionState(
    async (
      _: ActionResult<{ id: string }> | null,
      formData: FormData,
    ): Promise<ActionResult<{ id: string }>> => {
      const body = String(formData.get("body") ?? "").trim();
      if (!body) return { ok: false, error: "Введите комментарий" };

      // Без сети комментарий ложится в общую очередь (SPEC, этап 4) и уйдёт
      // при подключении; черновик чистим сразу, как при успешной отправке.
      if (!online) {
        enqueueComment({ issueKey, body });
        toast.push({
          tone: "info",
          title: "Сохранено офлайн",
          description: `${issueKey}: комментарий отправится при подключении`,
        });
        return { ok: true, data: { id: `pending-${Date.now()}` } };
      }

      return actionAddComment(issueKey, body);
    },
    null,
  );

  const [deletePendingId, setDeletePendingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  const [draftPreview, setDraftPreview] = React.useState(false);

  // После успешной отправки очищаем черновик (включая предпросмотр).
  React.useEffect(() => {
    if (addState?.ok) {
      setDraft("");
      setDraftPreview(false);
    }
  }, [addState]);

  const handleDelete = async (commentId: string) => {
    if (!confirm("Удалить комментарий?")) return;
    setDeletePendingId(commentId);
    const res = await actionDeleteComment(issueKey, commentId);
    setDeletePendingId(null);
    if (!res.ok) {
      alert(res.error || "Не удалось удалить комментарий");
    }
  };

  const sorted = React.useMemo(
    () => [...comments].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()),
    [comments],
  );

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3">
      <h3 className="text-xs font-semibold">Комментарии</h3>

      {sorted.length === 0 ? (
        <p className="text-xs text-muted-foreground">Комментариев пока нет</p>
      ) : (
        <div className="flex flex-col gap-3">
          {sorted.map((c) => (
            <div key={c.id} className="rounded-md border border-border/60 bg-background/40 p-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{c.author || "Пользователь"}</span>
                  <span>·</span>
                  <time dateTime={c.createdAt.toString()}>{new Date(c.createdAt).toLocaleString()}</time>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-muted-foreground hover:text-destructive"
                  disabled={deletePendingId === c.id}
                  onClick={() => handleDelete(c.id)}
                  aria-label="Удалить комментарий"
                >
                  <Trash2 size={12} />
                </Button>
              </div>
              <div className="prose prose-sm max-w-none dark:prose-invert prose-p:my-1 prose-ul:my-1 prose-ol:my-1">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{c.body}</ReactMarkdown>
              </div>
            </div>
          ))}
        </div>
      )}

      <form action={addAction} className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground">Комментарий · Markdown</span>
          <div
            className="ml-auto flex overflow-hidden rounded-md border border-border"
            role="group"
            aria-label="Режим редактора комментария"
          >
            <button
              type="button"
              aria-pressed={!draftPreview}
              onClick={() => setDraftPreview(false)}
              className={`px-2 py-0.5 text-[11px] transition-colors ${
                !draftPreview ? "bg-surface-2 font-medium" : "text-muted-foreground hover:bg-surface-2"
              }`}
            >
              Правка
            </button>
            <button
              type="button"
              aria-pressed={draftPreview}
              onClick={() => setDraftPreview(true)}
              className={`border-l border-border px-2 py-0.5 text-[11px] transition-colors ${
                draftPreview ? "bg-surface-2 font-medium" : "text-muted-foreground hover:bg-surface-2"
              }`}
            >
              Предпросмотр
            </button>
          </div>
        </div>

        <textarea
          name="body"
          rows={3}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Написать комментарий (Markdown поддерживается)"
          className={`w-full resize-y rounded-md border border-border bg-background/60 p-2 text-sm outline-none focus:border-accent ${
            draftPreview ? "hidden" : ""
          }`}
        />
        {draftPreview ? (
          <div className="min-h-[72px] rounded-md border border-border bg-background/60 p-2 text-sm">
            {draft.trim().length > 0 ? (
              <div className="prose prose-sm max-w-none dark:prose-invert prose-p:my-1 prose-ul:my-1 prose-ol:my-1">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{draft}</ReactMarkdown>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Черновик пуст — напишите текст.</p>
            )}
          </div>
        ) : null}

        {addState && !addState.ok && addState.error ? (
          <p className="text-xs text-destructive">{addState.error}</p>
        ) : null}
        <div className="flex justify-end">
          <Button
            type="submit"
            size="sm"
            disabled={addPending || draft.trim().length === 0}
          >
            <Send size={14} className="mr-1" />
            Отправить
          </Button>
        </div>
      </form>
    </section>
  );
}





