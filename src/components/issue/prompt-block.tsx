"use client";

import * as React from "react";
import { ChevronDown, Copy, Eye, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Блок с текстом промпта для ИИ-агента — основной артефакт продукта (SPEC 7.1.9).
 * Текст всегда доступен для чтения и копирования вручную: «магия» не должна
 * быть единственным способом добраться до содержимого.
 */
export function PromptBlock({
  prompt,
  loading,
  copied,
  issueKey,
  onCopy,
  defaultOpen = false,
}: {
  prompt: string | null;
  loading: boolean;
  copied: boolean;
  issueKey: string;
  onCopy: () => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);

  return (
    <section className="rounded-lg border border-accent/30 bg-accent/5">
      <header className="flex items-center gap-2 px-3 py-2">
        <Sparkles size={14} className="text-accent" aria-hidden />
        <h3 className="text-xs font-semibold">Промпт для ИИ-агента</h3>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="ml-auto inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
          aria-expanded={open}
        >
          <Eye size={12} aria-hidden />
          {open ? "Скрыть" : "Показать"}
          <ChevronDown size={12} className={cn("transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </header>

      <div className="px-3 pb-3">
        {loading ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 size={12} className="animate-spin" aria-hidden />
            Собираю промпт…
          </p>
        ) : prompt ? (
          <>
            <pre
              className={cn(
                "scrollbar-slim overflow-auto rounded-md border border-border bg-surface p-2 font-mono text-[11px] leading-relaxed",
                !open && "max-h-20",
              )}
            >
              {prompt}
            </pre>
            <Button
              variant="primary"
              size="sm"
              className="mt-2 w-full"
              onClick={onCopy}
              aria-label={`Скопировать промпт задачи ${issueKey}`}
            >
              <Copy size={13} />
              {copied ? "Промпт в буфере обмена" : "Скопировать промпт"}
            </Button>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">Промпт недоступен: откройте задачу целиком.</p>
        )}
      </div>
    </section>
  );
}