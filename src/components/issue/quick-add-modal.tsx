"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Sparkles, CornerDownLeft, FileText, Loader2 } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { parseQuickAdd, describeTokens, templateToQuickAddLine } from "@/lib/quick-add";
import { cn } from "@/lib/utils";
import { useOfflineQueue } from "@/components/offline/offline-provider";
import { actionQuickAdd } from "@/app/actions";
import { actionListTemplates } from "@/app/actions/stage3";
import type { TemplateDto } from "@/server/services/templates";

type QuickAddTarget = { id: string; key: string; name: string } | null;

/**
 * Быстрое создание задачи одной строкой (SPEC 7.1.8).
 * Путь от нажатия `n` до сохранённой карточки — 4 нажатия и не более 2 секунд.
 */
export function QuickAddModal({
  open,
  onOpenChange,
  defaultProject,
  projects,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProject: QuickAddTarget;
  projects: Exclude<QuickAddTarget, null>[];
}) {
  const router = useRouter();
  const toast = useToast();
  const { online, enqueueCreate } = useOfflineQueue();
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [templates, setTemplates] = React.useState<TemplateDto[] | null>(null);
  const [templatesLoading, setTemplatesLoading] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setValue("");
      // Фокус после появления диалога, иначе Radix перехватывает его.
      const timer = setTimeout(() => inputRef.current?.focus(), 30);
      return () => clearTimeout(timer);
    }
  }, [open]);

  // Шаблоны (SPEC 7.3.4) грузятся лениво при первом открытии диалога.
  React.useEffect(() => {
    if (!open || templates !== null || templatesLoading) return;
    setTemplatesLoading(true);
    void actionListTemplates().then((result) => {
      setTemplatesLoading(false);
      setTemplates(result.ok ? result.data : []);
    });
  }, [open, templates, templatesLoading]);

  const applyTemplate = (template: TemplateDto) => {
    setValue(templateToQuickAddLine(template));
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const parsed = React.useMemo(() => {
    if (value.trim().length === 0) return null;
    return parseQuickAdd(value);
  }, [value]);

  const tokens = parsed?.ok ? parsed.value.tokens : [];
  const previewParts = parsed?.ok ? describeTokens(parsed.value) : [];

  const submit = async () => {
    if (!parsed || !parsed.ok || pending) return;

    // Офлайн: строка уходит в очередь и создастся при подключении (SPEC, этап 4).
    if (!online) {
      enqueueCreate({ input: value, projectId: defaultProject?.id });
      onOpenChange(false);
      toast.push({
        tone: "info",
        title: "Сохранено офлайн",
        description: "Задача создастся автоматически при подключении",
      });
      return;
    }

    setPending(true);
    const result = await actionQuickAdd({ input: value, projectId: defaultProject?.id });
    setPending(false);

    if (!result.ok) {
      toast.push({ tone: "error", title: "Задача не создана", description: result.error });
      return;
    }

    onOpenChange(false);
    toast.push({
      tone: "success",
      title: `${result.data.key} создана`,
      description: result.data.title,
    });
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Новая задача"
        description="Опишите задачу одной строкой. Токены подсвечиваются и применяются автоматически."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Отмена
            </Button>
            <Button
              variant="primary"
              onClick={submit}
              disabled={!parsed?.ok || pending}
              aria-label="Создать задачу"
            >
              {pending ? <Loader2 size={15} className="animate-spin" /> : <CornerDownLeft size={15} />}
              Создать
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="relative">
            <TextareaWithHighlight
              ref={inputRef}
              value={value}
              onChange={setValue}
              tokens={tokens}
              onSubmit={submit}
              placeholder="Добавить тёмную тему @Acme #клиент-acme #frontend !HIGH BUG @2026-04-01 ?90"
            />
          </div>

          {parsed && !parsed.ok ? (
            <p role="alert" className="text-sm text-danger">
              {parsed.error.message}
            </p>
          ) : null}

          {previewParts.length > 0 ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-surface-2 px-3 py-2 text-xs text-muted-foreground">
              {previewParts.map((part) => (
                <span key={part}>{part}</span>
              ))}
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <FileText size={12} aria-hidden />
                Шаблоны
              </span>
              <span className="text-[11px] text-muted-foreground">
                заполняют строку — отредактируйте её перед созданием
              </span>
            </div>
            {templatesLoading && templates === null ? (
              <p className="text-xs text-muted-foreground">Загружаю шаблоны…</p>
            ) : templates && templates.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {templates.map((template) => (
                  <button
                    key={template.id}
                    type="button"
                    onClick={() => applyTemplate(template)}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-xs transition-colors hover:border-accent hover:bg-surface-2"
                    title={template.body ? template.body.slice(0, 300) : template.title}
                  >
                    <span className="truncate">{template.title}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {template.type}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Шаблонов пока нет — создайте их из задачи («Сохранить как шаблон») или в
                настройках.
              </p>
            )}
          </div>

          <details className="rounded-md border border-border px-3 py-2 text-xs">
            <summary className="cursor-pointer select-none font-medium">
              Синтаксис токенов
            </summary>
            <dl className="mt-2 grid gap-1.5 sm:grid-cols-2">
              <TokenRow token="@Название" desc="проект (или ключ проекта)" />
              <TokenRow token="#метка" desc="метка, создаётся при необходимости" />
              <TokenRow token="!HIGH" desc="приоритет: URGENT, HIGH, MEDIUM, LOW, LOWEST" />
              <TokenRow token="BUG" desc="тип: TASK, FEATURE, BUG, CHORE" />
              <TokenRow token="@2026-04-01" desc="дедлайн: дата, +7, сегодня, пн…вс" />
              <TokenRow token="?90" desc="оценка в минутах, кратно 5" />
              <TokenRow token="--" desc="всё после — описание задачи" />
              <TokenRow token="#!" desc="создать в бэклоге" />
            </dl>
          </details>

          {defaultProject ? (
            <p className="text-xs text-muted-foreground">
              Проект по умолчанию:{" "}
              <span className="font-medium text-foreground">
                {defaultProject.key} · {defaultProject.name}
              </span>
              . Чтобы задать другой, добавьте токен @Название.
            </p>
          ) : parsed?.ok && parsed.value.projectQuery ? (
            <p className="text-xs text-muted-foreground">
              Проект из строки:{" "}
              <span className="font-medium text-foreground">{parsed.value.projectQuery}</span>. Если такого
              проекта нет, задача не будет создана.
            </p>
          ) : (
            <p className="text-xs text-danger">
              Проект не выбран: укажите его токеном @Название или задайте проект по умолчанию в настройках.
              {projects.length > 0 ? ` Доступно: ${projects.map((p) => p.key).join(", ")}` : ""}
            </p>
          )}

          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Sparkles size={13} aria-hidden />
            После создания откройте задачу и скопируйте промпт для ИИ-агента.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TokenRow({ token, desc }: { token: string; desc: string }) {
  return (
    <div className="flex gap-2">
      <dt className="shrink-0 font-mono text-foreground">{token}</dt>
      <dd className="text-muted-foreground">{desc}</dd>
    </div>
  );
}

/**
 * Поле ввода с подсветкой распознанных токенов: визуальный слой поверх
 * прозрачного textarea, чтобы не терять нативное поведение ввода.
 */
function TextareaWithHighlight({
  value,
  onChange,
  tokens,
  onSubmit,
  placeholder,
  ref,
}: {
  value: string;
  onChange: (value: string) => void;
  tokens: { start: number; end: number }[];
  onSubmit: () => void;
  placeholder: string;
  ref: React.Ref<HTMLTextAreaElement>;
}) {
  const segments = React.useMemo(() => {
    const result: { text: string; highlighted: boolean }[] = [];
    let cursor = 0;
    for (const token of [...tokens].sort((a, b) => a.start - b.start)) {
      if (token.start > cursor) {
        result.push({ text: value.slice(cursor, token.start), highlighted: false });
      }
      result.push({ text: value.slice(token.start, token.end), highlighted: true });
      cursor = token.end;
    }
    if (cursor < value.length) {
      result.push({ text: value.slice(cursor), highlighted: false });
    }
    return result;
  }, [value, tokens]);

  const shared = "font-mono text-sm leading-6 whitespace-pre-wrap break-words";

  return (
    <div className="relative">
      <pre
        aria-hidden
        className={cn(
          shared,
          "pointer-events-none absolute inset-0 rounded-md border border-transparent px-2.5 py-2",
        )}
      >
        {segments.length === 0 ? (
          <span className="text-muted-foreground">{placeholder}</span>
        ) : (
          segments.map((segment, index) => (
            <span
              key={index}
              className={cn(segment.highlighted && "rounded bg-accent/20 text-accent font-medium")}
            >
              {segment.text}
            </span>
          ))
        )}
      </pre>
      <textarea
        ref={ref}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            onSubmit();
          }
        }}
        placeholder={placeholder}
        rows={3}
        spellCheck={false}
        className={cn(
          shared,
          "relative w-full resize-y rounded-md border border-border bg-surface px-2.5 py-2",
          "placeholder:text-transparent focus-visible:outline-2 focus-visible:outline-ring",
        )}
      />
    </div>
  );
}