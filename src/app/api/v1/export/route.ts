import { AppError } from "@/lib/errors";
import { isExportFormat } from "@/lib/import-export";
import { buildExportFile } from "@/server/services/import-export";
import { handleError, queryValue, requireApiUser } from "../_shared";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/export?format=json|md|csv&project=KEY&issue=KEY (SPEC 6.6, 7.2.5).
 *
 * - `project` — выгрузка проекта (любой формат);
 * - без `project` — все данные инсталляции, только JSON (бэкап, SPEC 7.1.10);
 * - `issue` — одна задача.
 */
export async function GET(request: Request) {
  try {
    await requireApiUser();
    const url = new URL(request.url);

    const format = queryValue(url.searchParams.get("format"));
    if (!isExportFormat(format)) {
      throw AppError.validation("Укажите формат выгрузки", { format: "json, md или csv" });
    }

    const file = await buildExportFile({
      format,
      projectKey: queryValue(url.searchParams.get("project")),
      issueKey: queryValue(url.searchParams.get("issue")),
    });

    return new Response(file.content, {
      headers: {
        "Content-Type": file.contentType,
        // Имя файла ASCII (ключ проекта — латиница), дата — в имени.
        "Content-Disposition": `attachment; filename="${file.filename}"`,
      },
    });
  } catch (e) {
    return handleError(e);
  }
}
