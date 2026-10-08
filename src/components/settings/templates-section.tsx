"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { ISSUE_TYPES, TYPE_META, type IssueTypeCode } from "@/lib/constants";
import { colorForLabel } from "@/lib/labels";
import { actionCreateTemplate, actionDeleteTemplate } from "@/app/actions/stage3";
import type { TemplateDto } from "@/server/services/templates";

/** Шаблоны задач (SPEC 7.3.4): список, создание, удаление пользовательских. */

function splitLabels(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function TemplatesSection({ templates }: { templates: TemplateDto[] }) {
  const router = useRouter();
  const toast = useToast();

  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [type, setType] = React.useState<IssueTypeCode>("TASK");
  const [labels, setLabels] = React.useState("");
  const [body, setBody] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [pending, setPending] = React.useState(false);

  // Системные — первыми, остальные по дате создания.
  const ordered = React.useMemo(
    () => [...templates].sort((a, b) => Number(b.isSystem) - Number(a.isSystem)),
    [templates],
  );

  const resetForm = () => {
    setTitle("");
    setType("TASK");
    setLabels("");
    setBody("");
    setErrors({});
  };

  const toggleForm = () => {
    const next = !open;
    setOpen(next);
    if (next) resetForm();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;

    const trimmed = title.trim();
    if (trimmed.length === 0) {
      setErrors({ title: "Укажите заголовок шаблона" });
      return;
    }

    setPending(true);
    setErrors({});
    const result = await actionCreateTemplate({
      title: trimmed,
      body: body.trim() || null,
      type,
      labels: splitLabels(labels),
    });
    setPending(false);

    if (!result.ok) {
      setErrors(result.fields ?? {});
      toast.push({ tone: "error", title: "Шаблон не создан", description: result.error });
      return;
    }

    setOpen(false);
    resetForm();
    toast.push({ tone: "success", title: `Шаблон «${result.data.title}» создан` });
    router.refresh();
  };

  const remove = async (template: TemplateDto) => {
    const confirmed = window.confirm(`Удалить шаблон «${template.title}»? Действие необратимо.`);
    if (!confirmed) return;

    const result = await actionDeleteTemplate(template.id);
    if (!result.ok) {
      toast.push({ tone: "error", title: "Не удалось удалить", description: result.error });
      return;
    }
    toast.push({ tone: "success", title: "Шаблон удалён" });
    router.refresh();
  };

  return (
    <section className="rounded-lg border border-border bg-surface">
      <header className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Шаблоны задач</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Сохранить задачу как шаблон можно на странице задачи кнопкой „Сохранить как шаблон“.
          </p>
        </div>
        <Button variant={open ? "secondary" : "outline"} size="sm" onClick={toggleForm}>
          {open ? <X size={14} aria-hidden /> : <Plus size={14} aria-hidden />}
          {open ? "Закрыть" : "Новый шаблон"}
        </Button>
      </header>

      {open ? (
        <form
          className="flex flex-col gap-4 border-b border-border bg-surface-2/50 p-4"
          onSubmit={(event) => void submit(event)}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Заголовок" required error={errors.title} htmlFor="template-title">
              <Input
                id="template-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Рефакторинг модуля оплаты"
                maxLength={200}
                autoFocus
              />
            </Field>

            <Field label="Тип" htmlFor="template-type">
              <select
                id="template-type"
                value={type}
                onChange={(event) => setType(event.target.value as IssueTypeCode)}
                className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm"
              >
                {ISSUE_TYPES.map((code) => (
                  <option key={code} value={code}>
                    {TYPE_META[code].title}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field
            label="Метки"
            hint="Через пробел или запятые — подставятся в задачу"
            error={errors.labels}
            htmlFor="template-labels"
          >
            <Input
              id="template-labels"
              value={labels}
              onChange={(event) => setLabels(event.target.value)}
              placeholder="api docs urgent"
            />
          </Field>

          <Field
            label="Описание"
            hint="Текст шаблона — подставляется в описание задачи"
            error={errors.body}
            htmlFor="template-body"
          >
            <Textarea
              id="template-body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={4}
              maxLength={5000}
              placeholder="Шаги, ссылки, критерии готовности…"
            />
          </Field>

          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={toggleForm}>
              Отмена
            </Button>
            <Button variant="primary" type="submit" disabled={pending}>
              {pending ? "Сохранение…" : "Создать"}
            </Button>
          </div>
        </form>
      ) : null}

      {ordered.length === 0 ? (
        <EmptyState
          className="m-4"
          title="Шаблонов пока нет"
          description="Сохраните задачу как шаблон на её странице — она появится в этом списке."
        />
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {ordered.map((template) => (
            <li key={template.id} className="flex items-center gap-2 px-4 py-2.5">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <span className="max-w-full truncate text-sm font-medium">{template.title}</span>
                <Badge>{TYPE_META[template.type].title}</Badge>
                {template.isSystem ? <Badge>Системный</Badge> : null}
                {template.labels.map((label) => (
                  <Badge key={label} color={colorForLabel(label)}>
                    {label}
                  </Badge>
                ))}
                {template.body ? (
                  <span className="w-full truncate text-xs text-muted-foreground">{template.body}</span>
                ) : null}
              </div>
              {template.isSystem ? null : (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => void remove(template)}
                  title={`Удалить шаблон ${template.title}`}
                  aria-label={`Удалить шаблон ${template.title}`}
                >
                  <Trash2 size={14} />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
