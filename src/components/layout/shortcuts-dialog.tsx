"use client";

import { formatCombo, groupShortcuts } from "@/lib/keyboard";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Kbd } from "@/components/search/search-dialog";

/** Справка по горячим клавишам. Список берётся из общего реестра (SPEC 7.1.10). */
export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const groups = groupShortcuts();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Горячие клавиши" size="md">
        <div className="flex flex-col gap-5">
          {[...groups.entries()].map(([group, items]) => (
            <section key={group}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {group}
              </h3>
              <ul className="flex flex-col gap-1.5">
                {items.map((shortcut) => (
                  <li key={shortcut.combo} className="flex items-center justify-between gap-4">
                    <span className="text-sm">{shortcut.description}</span>
                    <Kbd>{formatCombo(shortcut.combo)}</Kbd>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="border-t border-border pt-3 text-xs text-muted-foreground">
            В полях ввода срабатывают только сочетания с Ctrl. Строка вида «g d» — двухклавишная: нажмите
            «g», затем «d».
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}