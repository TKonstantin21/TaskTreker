"use client";

import * as React from "react";
import { useActionState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { actionAddComment, actionDeleteComment, type ActionResult } from "@/app/actions";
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
  const [addState, addAction, addPending] = useActionState(
    async (
      _: ActionResult<{ id: string }> | null,
      formData: FormData,
    ): Promise<ActionResult<{ id: string }>> => {
      const body = String(formData.get("body") ?? "").trim();
      if (!body) return { ok: false, error: "Введите комментарий" };
      return actionAddComment(issueKey, body);
    },
    null,
  );

  const [deletePendingId, setDeletePendingId] = React.useState<string | null>(null);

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
        <textarea
          name="body"
          rows={3}
          placeholder="Написать комментарий (Markdown поддерживается)"
          className="w-full resize-y rounded-md border border-border bg-background/60 p-2 text-sm outline-none focus:border-accent"
          required
        />
        {addState && !addState.ok && addState.error ? (
          <p className="text-xs text-destructive">{addState.error}</p>
        ) : null}
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={addPending}>
            <Send size={14} className="mr-1" />
            Отправить
          </Button>
        </div>
      </form>
    </section>
  );
}





