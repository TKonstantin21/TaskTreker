import { commentSchema } from "@/lib/validation";
import { addComment, listComments } from "@/server/services/comments";
import { getIssueDtoByKey } from "@/server/services/issues";
import { created, handleError, ok, requireApiUser } from "../../../_shared";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ key: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { key } = await params;
    const issue = await getIssueDtoByKey(key);
    const comments = await listComments(issue.id);
    return ok({ comments });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { key } = await params;
    const issue = await getIssueDtoByKey(key);
    const body: unknown = await request.json();
    const parsed = commentSchema.safeParse(body);
    if (!parsed.success) return handleError(parsed.error);
    const comment = await addComment(issue.id, parsed.data);
    return created({ comment });
  } catch (e) {
    return handleError(e);
  }
}




