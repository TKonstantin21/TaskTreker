import { getReportSummary } from "@/server/services/reports";
import { buildReportMarkdown } from "@/lib/reports";
import { handleError, ok, requireApiUser } from "../../_shared";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/reports/summary?project=&from=&to=&stuckDays= (SPEC 9).
 * ?format=md — экспорт отчёта в Markdown (SPEC 7.3.3).
 */
export async function GET(request: Request) {
  try {
    await requireApiUser();
    const url = new URL(request.url);
    const report = await getReportSummary({
      project: url.searchParams.get("project") ?? undefined,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      stuckDays: url.searchParams.get("stuckDays") ?? undefined,
    });

    if (url.searchParams.get("format") === "md") {
      return new Response(buildReportMarkdown(report), {
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="report-${report.from}-${report.to}.md"`,
        },
      });
    }
    return ok({ report });
  } catch (e) {
    return handleError(e);
  }
}
