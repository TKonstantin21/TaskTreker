import { updateIssueSchema, type UpdateIssueInput } from "@/lib/validation";
import { bulkUpdateIssues, deleteIssueByKey, getIssueDtoByKey, updateIssueByKey } from "@/server/services/issues";
import { handleError, ok, requireApiUser } from "../../_shared";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ key: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { key } = await params;
    const issue = await getIssueDtoByKey(key);
    return ok({ issue });
  } catch (e) {
    return handleError(e);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { key } = await params;
    const body: unknown = await request.json();

    // Массовое обновление: { keys: [...], patch: {...} }
    if (
      typeof body === "object" &&
      body !== null &&
      Array.isArray((body as { keys?: unknown }).keys)
    ) {
      const { keys, patch } = body as { keys: string[]; patch: unknown };
      const result = await bulkUpdateIssues(keys, (patch ?? {}) as UpdateIssueInput);
      return ok(result);
    }

    const parsed = updateIssueSchema.safeParse(body);
    if (!parsed.success) return handleError(parsed.error);
    const issue = await updateIssueByKey(key, parsed.data);
    return ok({ issue });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { key } = await params;
    const issue = await getIssueDtoByKey(key);
    await deleteIssueByKey(issue.key);
    return ok({ key: issue.key, deleted: true });
  } catch (e) {
    return handleError(e);
  }
}