"use client";

import * as React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

/**
 * Рендер Markdown без сырого HTML.
 *
 * react-markdown по умолчанию не выполняет HTML из ввода (raw HTML просто
 * игнорируется), поэтому dangerouslySetInnerHTML здесь не используется
 * вообще — это закрывает XSS из описаний задач (SPEC 10).
 */
export function MarkdownView({
  source,
  className,
}: {
  source: string;
  className?: string;
}) {
  return (
    <div className={cn("prose-task text-sm", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ children, href }) => (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow">
              {children}
            </a>
          ),
          input: ({ checked }) => (
            <input type="checkbox" checked={checked ?? false} readOnly aria-label="Пункт чеклиста" />
          ),
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}