"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { PROJECT_COLORS } from "@/lib/constants";
import { normalizeProjectKey } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { actionCreateProject, actionUpdateProject } from "@/app/actions";
import type { ActionResult } from "@/app/actions";
import type { ProjectListItem } from "@/server/services/projects";

type ProjectDraft = {
  name: string;
  key: string;
  description: string;
  color: string;
  repoUrl: string;
  stackNotes: string;
  wipLimit: string;
};

function emptyDraft(): ProjectDraft {
  return {
    name: "",
    key: "",
    description: "",
    color: PROJECT_COLORS[0],
    repoUrl: "",
    stackNotes: "",
    wipLimit: "",
  };
}

function toDraft(project: ProjectListItem): ProjectDraft {
  return {
    name: project.name,
    key: project.key,
    description: project.description ?? "",
    color: project.color,
    repoUrl: project.repoUrl ?? "",
    stackNotes: project.stackNotes ?? "",
    wipLimit: project.wipLimit === null ? "" : String(project.wipLimit),
  };
}

/** Создание и редактирование проекта (SPEC 7.1.2). */
export function ProjectFormDialog({
  project,
  triggerLabel = "Новый проект",
  triggerVariant = "primary",
  autoOpen = false,
}: {
  project?: ProjectListItem;
  triggerLabel?: string;
  triggerVariant?: "primary" | "outline";
  autoOpen?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = React.useState(autoOpen);
  const [draft, setDraft] = React.useState<ProjectDraft>(() =>
    project ? toDraft(project) : emptyDraft(),
  );
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);
  // Пользователь сам правил ключ — авто-подстановка из названия больше не трогает его.
  const [keyTouched, setKeyTouched] = React.useState(() => Boolean(project));
  const nameRef = React.useRef<HTMLInputElement>(null);

  const patch = (partial: Partial<ProjectDraft>) => setDraft((prev) => ({ ...prev, ...partial }));

  // Ключ подставляется из названия, пока пользователь не правил его руками.
  const onNameChange = (name: string) => {
    patch({ name, key: keyTouched ? draft.key : normalizeProjectKey(name).slice(0, 8) });
  };

  const onKeyChange = (raw: string) => {
    const prev = draft.key;
    // Авто-ключ занял все 8 символов: первая клавиша начинает собственный ключ.
    const restart = !keyTouched && prev.length === 8 && raw.startsWith(prev) && raw !== prev;
    const normalized = normalizeProjectKey(restart ? raw.slice(prev.length) : raw).slice(0, 8);
    if (restart && normalized === "") return;
    setKeyTouched(true);
    patch({ key: normalized });
  };

  const submit = async () => {
    if (pending) return;
    setPending(true);
    setErrors({});

    const payload = {
      name: draft.name.trim(),
      key: normalizeProjectKey(draft.key),
      description: draft.description.trim() || null,
      color: draft.color,
      repoUrl: draft.repoUrl.trim() || null,
      stackNotes: draft.stackNotes.trim() || null,
      wipLimit: draft.wipLimit ? Number(draft.wipLimit) : null,
    };

    const result: ActionResult<unknown> = project
      ? await actionUpdateProject(project.id, payload)
      : await actionCreateProject(payload);

    setPending(false);

    if (!result.ok) {
      setErrors(result.fields ?? {});
      toast.push({ tone: "error", title: "Проект не сохранён", description: result.error });
      return;
    }

    setOpen(false);
    toast.push({ tone: "success", title: project ? "Проект обновлён" : "Проект создан" });
    router.refresh();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setDraft(project ? toDraft(project) : emptyDraft());
          setKeyTouched(Boolean(project));
          setErrors({});
          setTimeout(() => nameRef.current?.focus(), 30);
        }
      }}
    >
      <Button variant={triggerVariant} onClick={() => setOpen(true)}>
        {triggerLabel === "Новый проект" ? <Plus size={15} /> : null}
        {triggerLabel}
      </Button>

      <DialogContent
        title={project ? `Проект ${project.key}` : "Новый проект"}
        description="Репозиторий и стек подставляются в промпт для ИИ-агента — заполните их сразу."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button variant="primary" onClick={submit} disabled={pending}>
              {project ? "Сохранить" : "Создать"}
            </Button>
          </>
        }
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
            <Field label="Название" required error={errors.name} htmlFor="project-name">
              <Input
                id="project-name"
                ref={nameRef}
                value={draft.name}
                onChange={(event) => onNameChange(event.target.value)}
                placeholder="Acme Landing"
                maxLength={80}
              />
            </Field>

            <Field
              label="Ключ"
              required
              error={errors.key}
              hint="2–8 символов: латиница и цифры, русские буквы транслитерируются"
              htmlFor="project-key"
            >
              <Input
                id="project-key"
                value={draft.key}
                onChange={(event) => onKeyChange(event.target.value)}
                placeholder="ACM"
                className="font-mono uppercase"
              />
            </Field>
          </div>

          <Field label="Описание" error={errors.description} htmlFor="project-description">
            <Textarea
              id="project-description"
              value={draft.description}
              onChange={(event) => patch({ description: event.target.value })}
              rows={2}
              placeholder="Что это за проект и кто заказчик"
            />
          </Field>

          <Field label="Цвет" htmlFor="project-color">
            <div className="flex flex-wrap gap-2">
              {PROJECT_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  id={color === draft.color ? "project-color" : undefined}
                  aria-label={`Цвет ${color}`}
                  aria-pressed={draft.color === color}
                  onClick={() => patch({ color })}
                  style={{ backgroundColor: color }}
                  className={cn(
                    "h-7 w-7 rounded-md border-2 transition-transform",
                    draft.color === color ? "border-foreground scale-110" : "border-transparent",
                  )}
                />
              ))}
            </div>
          </Field>

          <Field
            label="Репозиторий"
            error={errors.repoUrl}
            hint="Путь или URL — попадёт в промпт"
            htmlFor="project-repo"
          >
            <Input
              id="project-repo"
              value={draft.repoUrl}
              onChange={(event) => patch({ repoUrl: event.target.value })}
              placeholder="/home/dev/projects/acme-landing"
              className="font-mono text-xs"
            />
          </Field>

          <Field
            label="Стек"
            error={errors.stackNotes}
            hint="Коротко: Next.js 15, TypeScript, Prisma + SQLite"
            htmlFor="project-stack"
          >
            <Textarea
              id="project-stack"
              value={draft.stackNotes}
              onChange={(event) => patch({ stackNotes: event.target.value })}
              rows={2}
              placeholder="Next.js 15 (App Router), TypeScript, Prisma + SQLite, Tailwind"
            />
          </Field>

          <Field
            label="WIP-лимит «В работе»"
            error={errors.wipLimit}
            hint="Необязательно: предупреждение при перегрузе колонки"
            htmlFor="project-wip"
          >
            <Input
              id="project-wip"
              type="number"
              min={1}
              max={999}
              value={draft.wipLimit}
              onChange={(event) => patch({ wipLimit: event.target.value })}
              className="w-28"
            />
          </Field>

          <button type="submit" className="hidden" aria-hidden />
        </form>
      </DialogContent>
    </Dialog>
  );
}
