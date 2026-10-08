import { AppError } from "@/lib/errors";
import { isExportFormat, isImportMode, type ExportFormat } from "@/lib/import-export";
import { importIssues } from "@/server/services/import-export";
import { handleError, ok, requireApiUser } from "../_shared";

export const dynamic = "force-dynamic";

/** Максимальный размер файла импорта: 500 задач × 5000 символов описания с запасом. */
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Формат по расширению имени файла, если поле format не передано. */
function formatFromFilename(name: string): ExportFormat | undefined {
  const lower = name.toLowerCase();
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".csv")) return "csv";
  if (lower.endsWith(".md") || lower.endsWith(".markdown")) return "md";
  return undefined;
}

/**
 * POST /api/v1/import — multipart/form-data (SPEC 9, 6.6).
 *
 * Поля: `file` (`.md` / `.csv` / `.json`), `project` (ключ), `mode`
 * (`skip` — пропустить существующие по ключу, `duplicate` — создать дубликаты),
 * `dryRun=1` — предпросмотр без создания: counts, первые 10 строк, ошибки.
 */
export async function POST(request: Request) {
  try {
    await requireApiUser();

    const form = await request.formData().catch(() => null);
    if (!form) throw AppError.validation("Ожидается multipart/form-data", { file: "Передайте файл формом" });

    const file = form.get("file");
    if (!(file instanceof File)) {
      throw AppError.validation("Файл не передан", { file: "Выберите файл .md, .csv или .json" });
    }
    if (file.size > MAX_FILE_BYTES) {
      throw AppError.validation("Файл слишком большой", { file: "Не более 5 МБ за раз" });
    }

    const projectKey = String(form.get("project") ?? "").trim();
    if (projectKey === "") {
      throw AppError.validation("Не указан проект", { project: "Выберите проект для импорта" });
    }

    const rawFormat = String(form.get("format") ?? "");
    const format = isExportFormat(rawFormat) ? rawFormat : formatFromFilename(file.name);
    if (!format) {
      throw AppError.validation("Не удалось определить формат файла", { file: "Имя файла должно оканчиваться на .md, .csv или .json" });
    }

    const rawMode = String(form.get("mode") ?? "");
    const mode = isImportMode(rawMode) ? rawMode : "skip";
    const dryRunFlag = String(form.get("dryRun") ?? "");
    const dryRun = dryRunFlag === "1" || dryRunFlag === "true";

    const content = await file.text();
    const report = await importIssues({ projectKey, format, content, mode, dryRun });

    return ok(report, dryRun ? undefined : { status: 201 });
  } catch (e) {
    return handleError(e);
  }
}
