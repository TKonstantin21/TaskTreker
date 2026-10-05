import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border px-6 py-12 text-center",
        className,
      )}
    >
      {Icon ? <Icon size={28} className="text-muted-foreground" aria-hidden /> : null}
      <div className="space-y-1">
        <p className="font-medium">{title}</p>
        {description ? (
          <p className="mx-auto max-w-md text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-surface-2", className)} />;
}

export function Badge({
  className,
  color,
  children,
  title,
}: {
  className?: string;
  color?: string;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <span
      title={title}
      style={
        color
          ? {
              backgroundColor: `color-mix(in oklch, ${color} 18%, transparent)`,
              color,
              borderColor: `color-mix(in oklch, ${color} 35%, transparent)`,
            }
          : undefined
      }
      className={cn(
        "inline-flex max-w-full items-center gap-1 truncate rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium",
        className,
      )}
    >
      {children}
    </span>
  );
}