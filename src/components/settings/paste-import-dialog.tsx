"use client";

import * as React from "react";
import { ClipboardPaste, Download, HelpCircle, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { EXPORT_FORMATS, type ExportFormat } from "@/lib/import-export";
import { convertRawList, serializeConverted } from "@/lib/list-converter";

/**
 * Вставка списка задач из буфера обмена (SPEC 7.2.5, «импорт без файла»):
 * пользователь выбирает один из трёх форматов импорта (JSON / Markdown / CSV),
 * вставляет подготовленный текст и отправляет его в тот же конвейер, что и
 * загрузка файла — предпросмотр (dryRun), затем подтверждение импорта.
 * Содержимое можно скачать как файл соответствующего формата.
 */

type PasteImportDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Отправляет собранный File (имя paste.json / paste.md / paste.csv) в конвейер импорта. */
  onApply: (file: File) => void;
};

const FORMAT_TITLES: Record<ExportFormat, string> = {
  json: "JSON",
  md: "Markdown",
  csv: "CSV",
};

const FORMAT_HINTS: Record<ExportFormat, string> = {
  json: "Полный перенос: описание, чек-лист, метки, даты, приоритет.",
  md: "Секции «## KEY Название», описание и чек-листы «- [ ]».",
  csv: "Колонки через «;», первая строка — заголовки. Без описания и чек-листа.",
};

const PLACEHOLDERS: Record<ExportFormat, string> = {
  json: '{\n  "meta": { "project": "LGENKI" },\n  "issues": [\n    { "key": "LGENKI-1", "title": "Первая задача" }\n  ]\n}',
  md: "## LGENKI-1 Первая задача\nОписание задачи\n- [ ] пункт чек-листа",
  csv: "key;title;status;priority\nLGENKI-1;Первая задача;TODO;MEDIUM",
};

const EXTENSIONS: Record<ExportFormat, string> = { json: "json", md: "md", csv: "csv" };
const MIME_TYPES: Record<ExportFormat, string> = {
  json: "application/json",
  md: "text/markdown",
  csv: "text/csv",
};

// Шаблон сырого списка для конвертера: колонки, «Задача N.M:», чек-листы.
const TEMPLATE = `Колонка 1: Backlog
Задача 1.1: Название задачи
пункт чек-листа
ещё пункт чек-листа

Колонка 2: To Do
- Задача с буллетом: короткое описание
  - вложенный пункт чек-листа

Колонка 3: In Progress
- Что-то в работе

Колонка 4: Review
- Что-то на проверке

Колонка 5: Done
- Готовая задача`;

/** Мягкая подсказка при явном несоответствии текста выбранному формату. */
function detectMismatch(text: string, format: ExportFormat): string | null {
  if (format === "json" && !text.startsWith("{") && !text.startsWith("[")) {
    return "Текст не начинается с { или [ — возможно, выбран не тот формат.";
  }
  if (format === "csv") {
    const header = text.split(/\r?\n/, 1)[0] ?? "";
    if (!header.toLowerCase().includes("title")) {
      return "В первой строке нет колонки title — импорт сообщит об ошибке.";
    }
  }
  return null;
}

export function PasteImportDialog({ open, onOpenChange, onApply }: PasteImportDialogProps) {
  const toast = useToast();
  const [format, setFormat] = React.useState<ExportFormat>("json");
  const [text, setText] = React.useState("");
  const [warnings, setWarnings] = React.useState<string[]>([]);
  const [showTemplate, setShowTemplate] = React.useState(false);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  const trimmed = text.trim();
  const mismatch = trimmed ? detectMismatch(trimmed, format) : null;

  const handleChange = (next: boolean) => {
    if (!next) {
      setText("");
      setFormat("json");
      setWarnings([]);
    }
    onOpenChange(next);
  };

  const convertList = () => {
    if (!trimmed) return;
    const { issues, warnings: warns } = convertRawList(text);
    if (issues.length === 0) {
      setWarnings(warns);
      toast.push({
        tone: "error",
        title: "Список не распознан",
        description: warns[0] ?? "Проверьте, что каждая строка — это задача.",
      });
      return;
    }
    setText(serializeConverted(issues, format));
    setWarnings(warns);
    toast.push({
      tone: "success",
      title: `Распознано задач: ${issues.length}`,
      description: warns.length > 0 ? `Предупреждений: ${warns.length}` : undefined,
    });
  };

  const insertTemplate = () => {
    setText(TEMPLATE);
    setShowTemplate(false);
    textareaRef.current?.focus();
  };

  const readClipboard = async () => {
    if (!navigator.clipboard) {
      toast.push({
        tone: "error",
        title: "Браузер не поддерживает чтение буфера",
        description: "Вставьте текст вручную: кликните в поле и нажмите Ctrl+V",
      });
      return;
    }
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        toast.push({ tone: "info", title: "Буфер обмена пуст" });
        return;
      }
      setText(clip);
      textareaRef.current?.focus();
    } catch {
      toast.push({
        tone: "error",
        title: "Не удалось прочитать буфер",
        description: "Разрешите доступ к буферу или вставьте вручную: Ctrl+V в поле ниже",
      });
    }
  };

  const downloadFile = () => {
    if (!trimmed) return;
    const blob = new Blob([text], { type: `${MIME_TYPES[format]};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `tasks.${EXTENSIONS[format]}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const apply = () => {
    if (!trimmed) return;
    const file = new File([text], `paste.${EXTENSIONS[format]}`, {
      type: MIME_TYPES[format],
    });
    onApply(file);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleChange}>
      <DialogContent
        title="Вставить список задач"
        description="Вставьте подготовленный список из буфера или сырой текст (Trello, колонки, «Заголовок: описание») — кнопка «Конвертировать список» превратит его в выбранный формат импорта."
        size="lg"
        footer={
          <>
            <Button variant="ghost" disabled={!trimmed} onClick={downloadFile}>
              <Download size={14} aria-hidden />
              Скачать файл
            </Button>
            <div className="flex-1" />
            <Button variant="secondary" onClick={() => handleChange(false)}>
              Отмена
            </Button>
            <Button variant="primary" disabled={!trimmed} onClick={apply}>
              Предпросмотр
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-sm font-medium">Формат</p>
            <div className="mt-1 flex flex-wrap gap-2" role="radiogroup" aria-label="Формат списка">
              {EXPORT_FORMATS.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={format === value}
                  onClick={() => setFormat(value)}
                  className={
                    format === value
                      ? "rounded-md border border-accent bg-accent/10 px-3 py-1.5 text-sm font-medium text-foreground"
                      : "rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-muted-foreground hover:bg-surface-2"
                  }
                >
                  {FORMAT_TITLES[value]}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{FORMAT_HINTS[format]}</p>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowTemplate((prev) => !prev)}
              className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
              aria-expanded={showTemplate}
            >
              <HelpCircle size={12} aria-hidden />
              {showTemplate ? "Скрыть шаблон" : "Показать шаблон ввода"}
            </button>
            {showTemplate && (
              <div className="mt-2 rounded-md border border-border bg-surface-2 p-3">
                <p className="text-xs text-muted-foreground">
                  Эмодзи и иконки удаляются автоматически. Колонки распознаются по словам Backlog /
                  To Do / In Progress / Review / Done. Строки «Задача N.M:» создают задачи, строки
                  под ними — пункты чек-листа.
                </p>
                <pre className="mt-2 overflow-x-auto whitespace-pre-wrap font-mono text-xs text-foreground">
                  {TEMPLATE}
                </pre>
                <Button variant="outline" size="sm" className="mt-2" onClick={insertTemplate}>
                  Вставить шаблон
                </Button>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="paste-import-text" className="text-sm font-medium">
              Список задач
            </label>
            <textarea
              id="paste-import-text"
              ref={textareaRef}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={PLACEHOLDERS[format]}
              rows={14}
              spellCheck={false}
              className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-2 font-mono text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" onClick={() => void readClipboard()}>
              <ClipboardPaste size={14} aria-hidden />
              Прочитать буфер
            </Button>
            <Button variant="secondary" size="sm" disabled={!trimmed} onClick={convertList}>
              <Wand2 size={14} aria-hidden />
              Конвертировать список
            </Button>
            <span className="text-xs text-muted-foreground">
              Или кликните в поле и вставьте сочетанием Ctrl+V
            </span>
            {mismatch && (
              <span className="text-xs text-amber-600 dark:text-amber-400">{mismatch}</span>
            )}
          </div>

          {warnings.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-md border border-amber-300/40 bg-amber-50/50 p-2 text-xs text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-400">
              {warnings.map((warning, index) => (
                <li key={`${warning}-${index}`}>{warning}</li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
