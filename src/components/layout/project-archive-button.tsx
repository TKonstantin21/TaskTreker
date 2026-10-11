"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { actionSetProjectArchived } from "@/app/actions";

/** Отправляет проект в архив и обратно: незавершённые задачи не мешают (SPEC 7.1.2). */
export function ProjectArchiveButton({
  id,
  name,
  archived,
}: {
  id: string;
  name: string;
  archived: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = React.useState(false);

  const toggle = async () => {
    if (pending) return;
    setPending(true);
    const result = await actionSetProjectArchived(id, !archived);
    setPending(false);

    if (!result.ok) {
      toast.push({
        tone: "error",
        title: archived ? "Проект не восстановлен" : "Проект не отправлен в архив",
        description: result.error,
      });
      return;
    }

    toast.push({
      tone: "success",
      title: archived ? `Проект ${name} снова активен` : `Проект ${name} в архиве`,
      description: archived ? undefined : "Достаньте его кнопкой «Показать архив».",
    });
    router.refresh();
  };

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={toggle}
      disabled={pending}
      className="shrink-0 text-muted-foreground hover:text-foreground"
    >
      {archived ? <ArchiveRestore size={14} aria-hidden /> : <Archive size={14} aria-hidden />}
      {archived ? "Вернуть из архива" : "Архивировать"}
    </Button>
  );
}
