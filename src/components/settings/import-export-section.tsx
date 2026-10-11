"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ClipboardPaste, Download, FileUp, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { STATUS_META, type IssueStatusCode } from "@/lib/constants";
import { EXPORT_FORMATS, type ExportFormat, type ImportMode } from "@/lib/import-export";
import type { ImportReport } from "@/server/services/import-export";
import { PasteImportDialog } from "@/components/settings/paste-import-dialog";

/**
 * Импорт и экспорт (SPEC 6.6, 7.2.5, 7.1.10): выгрузка проекта/задачи/всех
 * данных файлом и перенос задач из .md/.csv/.json с предпросмотром —
 * сначала разбор без записи (dryRun), затем подтверждение.
 */

type ProjectOption = { key: string; name: string };

const FORMAT_TITLES: Record<ExportFormat, string> = {
  json: "JSON — полный перенос",
  md: "Markdown — чек-лист",
  csv: "CSV — таблица для Excel",
};

const MODE_TITLES: Record<ImportMode, string> = {
  skip: "Пропустить существующие по ключу",
  duplicate: "Создать дубликаты",
};

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod10 < 12 || mod10 > 14)) return few;
  return many;
}

async function postImport(body: FormData): Promise<ImportReport> {
  const response = await fetch("/api/v1/import", { method: "POST", body });
  const payload = (await response.json().catch(() => null)) as
    | { data?: ImportReport; error?: { message?: string } }
    | null;
  if (!response.ok || !payload?.data) {
    throw new Error(payload?.error?.message ?? "Не удалось выполнить импорт");
  }
  return payload.data;
}

export function ImportExportSection({ projects }: { projects: ProjectOption[] }) {
  const router = useRouter();
  const toast = useToast();

  // Экспорт
  const [exportProject, setExportProject] = React.useState("");
  const [exportFormat, setExportFormat] = React.useState<ExportFormat>("json");

  // Импорт
  const [importProject, setImportProject] = React.useState(projects[0]?.key ?? "");
  const [mode, setMode] = React.useState<ImportMode>("skip");
  const [file, setFile] = React.useState<File | null>(null);
  const [report, setReport] = React.useState<ImportReport | null>(null);
  const [phase, setPhase] = React.useState<"preview" | "done">("preview");
  const [pending, setPending] = React.useState(false);
  const [pasteOpen, setPasteOpen] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const downloadUrl = `/api/v1/export?format=${exportFormat}${exportProject ? `&project=${encodeURIComponent(exportProject)}` : ""}`;

  const runPreview = React.useCallback(
    async (next: { file: File; project: string; mode: ImportMode }) => {
      setPending(true);
      try {
        const body = new FormData();
        body.append("file", next.file);
        body.append("project", next.project);
        body.append("mode", next.mode);
        body.append("dryRun", "1");
        const result = await postImport(body);
        setReport(result);
        setPhase("preview");
      } catch (e) {
        setReport(null);
        toast.push({ tone: "error", title: "Файл не разобран", description: (e as Error).message });
      } finally {
        setPending(false);
      }
    },
    [toast],
  );

  const onFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.files?.[0] ?? null;
    setFile(next);
    setReport(null);
    setPhase("preview");
    if (!next) return;
    if (!importProject) {
      toast.push({ tone: "error", title: "Сначала выберите проект" });
      return;
    }
    void runPreview({ file: next, project: importProject, mode });
  };

  const onModeChange = (next: ImportMode) => {
    setMode(next);
    if (file && importProject) void runPreview({ file, project: importProject, mode: next });
  };

  const onProjectChange = (next: string) => {
    setImportProject(next);
    if (file && next) void runPreview({ file, project: next, mode });
  };

  const resetImport = () => {
    setFile(null);
    setReport(null);
    setPhase("preview");
    if (inputRef.current) inputRef.current.value = "";
  };

  const onPasteApply = (next: File) => {
    setFile(next);
    setReport(null);
    setPhase("preview");
    if (!importProject) {
      toast.push({ tone: "error", title: "Сначала выберите проект" });
      return;
    }
    void runPreview({ file: next, project: importProject, mode });
  };

  const submit = async () => {
    if (!file || !importProject || pending) return;
    setPending(true);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("project", importProject);
      body.append("mode", mode);
      const result = await postImport(body);
      setReport(result);
      setPhase("done");
      toast.push({
        tone: result.errors.length > 0 ? "info" : "success",
        title: `Импортировано: ${result.created} ${plural(result.created, "задача", "задачи", "задач")}`,
        description:
          result.skipped > 0
            ? `Пропущено существующих: ${result.skipped}` +
              (result.errors.length > 0 ? `, ошибок разбора: ${result.errors.length}` : "")
            : result.errors.length > 0
              ? `Ошибок разбора: ${result.errors.length}`
              : undefined,
      });
      resetImport();
      router.refresh();
    } catch (e) {
      toast.push({ tone: "error", title: "Импорт не выполнен", description: (e as Error).message });
    } finally {
      setPending(false);
    }
  };

  const formats: ExportFormat[] = exportProject ? [...EXPORT_FORMATS] : ["json"];

  return (
    <section className="rounded-lg border border-border bg-surface">
      <header className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Импорт и экспорт</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Выгрузка задач проекта или всех данных (SPEC 6.6) и перенос задач из Markdown, CSV или JSON.
        </p>
      </header>

      <div className="grid gap-4 border-b border-border bg-surface-2/50 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="Выгрузить" htmlFor="export-project" hint="Без проекта — только JSON со всеми данными">
          <select
            id="export-project"
            value={exportProject}
            onChange={(event) => {
              const next = event.target.value;
              setExportProject(next);
              if (!next) setExportFormat("json");
            }}
            className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm"
          >
            <option value="">Все проекты (полный бэкап)</option>
            {projects.map((project) => (
              <option key={project.key} value={project.key}>
                {project.key} — {project.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Формат" htmlFor="export-format">
          <select
            id="export-format"
            value={exportFormat}
            onChange={(event) => setExportFormat(event.target.value as ExportFormat)}
            className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm"
          >
            {formats.map((format) => (
              <option key={format} value={format}>
                {FORMAT_TITLES[format]}
              </option>
            ))}
          </select>
        </Field>

        <Button variant="primary" onClick={() => window.location.assign(downloadUrl)}>
          <Download size={14} aria-hidden />
          Скачать
        </Button>
      </div>

      <div className="flex flex-col gap-4 p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Проект для импорта" required htmlFor="import-project">
            <select
              id="import-project"
              value={importProject}
              onChange={(event) => onProjectChange(event.target.value)}
              className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm"
            >
              <option value="">— выберите проект —</option>
              {projects.map((project) => (
                <option key={project.key} value={project.key}>
                  {project.key} — {project.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Режим" htmlFor="import-mode" hint="Ключи сравниваются с задачами проекта">
            <select
              id="import-mode"
              value={mode}
              onChange={(event) => onModeChange(event.target.value as ImportMode)}
              className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm"
            >
              {(Object.keys(MODE_TITLES) as ImportMode[]).map((value) => (
                <option key={value} value={value}>
                  {MODE_TITLES[value]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Input
            ref={inputRef}
            type="file"
            accept=".md,.markdown,.csv,.json"
            onChange={onFileChange}
            className="h-9 max-w-full"
          />
          <span className="text-xs text-muted-foreground">
            {file ? file.name : "Подойдут .md, .csv и .json — до 500 задач за раз"}
          </span>
          <Button variant="outline" size="sm" onClick={() => setPasteOpen(true)}>
            <ClipboardPaste size={14} aria-hidden />
            Из буфера
          </Button>
          {file && (
            <Button variant="ghost" size="sm" onClick={resetImport}>
              Сбросить
            </Button>
          )}
        </div>

        {report && (
          <div className="rounded-md border border-border bg-surface-2/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm">
                {phase === "preview" ? (
                  <>
                    Распознано: <strong>{report.parsed}</strong>, будет создано:{" "}
                    <strong>{report.parsed - report.skipped}</strong>, пропущено: <strong>{report.skipped}</strong>
                  </>
                ) : (
                  <>
                    Создано: <strong>{report.created}</strong>, пропущено: <strong>{report.skipped}</strong>
                  </>
                )}
              </p>
              <div className="flex gap-2">
                {file && phase === "preview" && (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={pending || report.parsed === 0}
                    onClick={() => void submit()}
                  >
                    <FileUp size={14} aria-hidden />
                    Импортировать
                  </Button>
                )}
                {file && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pending}
                    onClick={() => void runPreview({ file, project: importProject, mode })}
                  >
                    <RefreshCw size={14} aria-hidden />
                    Пересчитать
                  </Button>
                )}
              </div>
            </div>

            {report.errors.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1 text-xs text-rose-600 dark:text-rose-400">
                {report.errors.slice(0, 10).map((error, index) => (
                  <li key={`${error.line}-${index}`}>
                    строка {error.line}: {error.message}
                  </li>
                ))}
                {report.errors.length > 10 && <li>… и ещё {report.errors.length - 10}</li>}
              </ul>
            )}

            {report.preview.length > 0 && (
              <table className="mt-2 w-full text-xs">
                <thead>
                  <tr className="text-left text-muted-foreground">
                    <th className="py-1 pr-2 font-medium">Ключ</th>
                    <th className="py-1 pr-2 font-medium">Название</th>
                    <th className="py-1 font-medium">Статус</th>
                  </tr>
                </thead>
                <tbody>
                  {report.preview.map((row, index) => (
                    <tr key={`${row.key}-${index}`} className="border-t border-border">
                      <td className="py-1 pr-2 font-mono">{row.key || "—"}</td>
                      <td className="max-w-[24rem] truncate py-1 pr-2">{row.title}</td>
                      <td className="py-1">{STATUS_META[row.status as IssueStatusCode]?.title ?? row.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              {phase === "preview"
                ? "Предпросмотр: данные ещё не записаны. Нажмите «Импортировать», чтобы создать задачи."
                : "Импорт завершён."}
            </p>
          </div>
        )}
      </div>

      <PasteImportDialog open={pasteOpen} onOpenChange={setPasteOpen} onApply={onPasteApply} />
    </section>
  );
}
