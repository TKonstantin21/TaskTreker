import { createIssueSchema } from "@/lib/validation";
import { createIssue, listIssues } from "@/server/services/issues";
import { quickAddIssue } from "@/server/services/quick-add";
import {
  created,
  handleError,
  ok,
  pagination,
  queryList,
  queryValue,
  requireApiUser,
} from "../_shared";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireApiUser();
    const url = new URL(request.url);
    const params = url.searchParams;
    const page = pagination(params);

    const result = await listIssues({
      projectId: queryValue(params.get("projectId")),
      statuses: queryList(params.get("status")),
      priorities: queryList(params.get("priority")),
      types: queryList(params.get("type")),
      labels: queryList(params.get("label")),
      labelMode: queryValue(params.get("labelMode")),
      search: queryValue(params.get("search")),
      due: queryValue(params.get("due")),
      sort: queryValue(params.get("sort")),
      limit: page.limit,
      cursor: page.cursor,
    });

    return ok({
      issues: result.issues,
      total: result.total,
      hasMore: result.hasMore,
      nextCursor: result.hasMore ? (result.issues.at(-1)?.id ?? null) : null,
    });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(request: Request) {
  try {
    await requireApiUser();
    const body = (await request.json()) as Record<string, unknown>;

    // Поддержка быстрого добавления одной строкой: { quickAdd: "..." }
    if (typeof body.quickAdd === "string") {
      const issue = await quickAddIssue({
        input: body.quickAdd,
        projectId: typeof body.projectId === "string" ? body.projectId : undefined,
        status: body.status === "TODO" ? "TODO" : undefined,
      });
      return created({ issue });
    }

    const parsed = createIssueSchema.safeParse(body);
    if (!parsed.success) return handleError(parsed.error);
    const issue = await createIssue(parsed.data);
    return created({ issue });
  } catch (e) {
    return handleError(e);
  }
}