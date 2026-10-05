"use client";

import * as React from "react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { actionAddLink, actionDeleteLink, type ActionResult } from "@/app/actions";
import { Link as LinkIcon, Trash2, Plus } from "lucide-react";
import Link from "next/link";

type LinkItem = {
  id: string;
  fromId: string;
  toId: string;
  type: "BLOCKS" | "BLOCKED_BY" | "RELATES_TO" | "DUPLICATES";
  to?: { key: string; title: string; status: string };
  from?: { key: string; title: string; status: string };
};

type Props = {
  issueKey: string;
  linksFrom: LinkItem[];
  linksTo: LinkItem[];
};

export function IssueLinks({ issueKey, linksFrom, linksTo }: Props) {
  const [addState, addAction, addPending] = useActionState(
    async (
      _: ActionResult<{ id: string }> | null,
      formData: FormData,
    ): Promise<ActionResult<{ id: string }>> => {
      const toKey = String(formData.get("toKey") ?? "").trim();
      const type = String(formData.get("type") ?? "RELATES_TO") as LinkItem["type"];
      if (!toKey) return { ok: false, error: "Укажите ключ задачи" };
      return actionAddLink(issueKey, toKey, type);
    },
    null,
  );

  const [deletePendingId, setDeletePendingId] = React.useState<string | null>(null);

  const handleDelete = async (linkId: string) => {
    if (!confirm("Удалить связь?")) return;
    setDeletePendingId(linkId);
    const res = await actionDeleteLink(issueKey, linkId);
    setDeletePendingId(null);
    if (!res.ok) alert(res.error || "Не удалось удалить связь");
  };

  const renderLink = (l: LinkItem, direction: "from" | "to") => {
    const targetKey = direction === "from" ? l.to?.key : l.from?.key;
    const targetTitle = direction === "from" ? l.to?.title : l.from?.title;
    return (
      <div key={l.id} className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-background/40 p-2 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <LinkIcon size={12} className="text-muted-foreground" />
          <span className="text-muted-foreground">{l.type}</span>
          <span>→</span>
          {targetKey ? (
            <Link href={`/tasks/${targetKey}`} className="truncate font-medium text-accent hover:underline">
              {targetKey} {targetTitle ? `· ${targetTitle}` : ""}
            </Link>
          ) : (
            <span className="truncate">{direction === "from" ? l.toId : l.fromId}</span>
          )}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-6 w-6 text-muted-foreground hover:text-destructive"
          disabled={deletePendingId === l.id}
          onClick={() => handleDelete(l.id)}
          aria-label="Удалить связь"
        >
          <Trash2 size={12} />
        </Button>
      </div>
    );
  };

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-3">
      <h3 className="text-xs font-semibold">Связи</h3>

      <div className="flex flex-col gap-2">
        {linksFrom.length === 0 && linksTo.length === 0 ? (
          <p className="text-xs text-muted-foreground">Связей нет</p>
        ) : (
          <>
            {linksFrom.map((l) => renderLink(l, "from"))}
            {linksTo.map((l) => renderLink(l, "to"))}
          </>
        )}
      </div>

      <form action={addAction} className="flex flex-wrap items-center gap-2">
        <input
          name="toKey"
          placeholder="Ключ задачи (напр. ACM-2)"
          className="h-8 flex-1 min-w-[140px] rounded-md border border-border bg-background/60 px-2 text-xs outline-none focus:border-accent"
          required
        />
        <select
          name="type"
          className="h-8 rounded-md border border-border bg-background/60 px-2 text-xs outline-none focus:border-accent"
          defaultValue="RELATES_TO"
        >
          <option value="BLOCKS">BLOCKS</option>
          <option value="BLOCKED_BY">BLOCKED_BY</option>
          <option value="RELATES_TO">RELATES_TO</option>
          <option value="DUPLICATES">DUPLICATES</option>
        </select>
        <Button type="submit" size="sm" disabled={addPending}>
          <Plus size={14} className="mr-1" />
          Добавить
        </Button>
        {addState && !addState.ok && addState.error ? (
          <p className="w-full text-xs text-destructive">{addState.error}</p>
        ) : null}
      </form>
    </section>
  );
}







