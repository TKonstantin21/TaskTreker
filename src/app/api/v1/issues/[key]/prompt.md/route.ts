import { getIssuePrompt } from "@/server/services/prompts";
import { promptFileName } from "@/lib/prompt";
import { handleError, queryValue, requireApiUser } from "../../../_shared";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ key: string }> };

/** Промпт задачи в Markdown — основной артефакт продукта (SPEC 7.1.9). */
export async function GET(request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { key } = await params;
    const url = new URL(request.url);

    const result = await getIssuePrompt(key, {
      includeProjectContext: queryValue(url.searchParams.get("context")) !== "false",
      includeChecklist: queryValue(url.searchParams.get("checklist")) !== "false",
      includeLinks: queryValue(url.searchParams.get("links")) !== "false",
    });

    const download = queryValue(url.searchParams.get("download")) === "1";
    const headers: Record<string, string> = {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "no-store",
    };
    if (download) {
      headers["Content-Disposition"] = `attachment; filename="${promptFileName(result.issueKey)}"`;
    }

    return new Response(result.prompt, { status: 200, headers });
  } catch (e) {
    return handleError(e);
  }
}