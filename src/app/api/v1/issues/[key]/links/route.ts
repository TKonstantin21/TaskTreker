import { linkSchema } from "@/lib/validation";
import { addLink, listLinks } from "@/server/services/links";
import { getIssueDtoByKey } from "@/server/services/issues";
import { created, handleError, ok, requireApiUser } from "../../../_shared";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ key: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { key } = await params;
    const issue = await getIssueDtoByKey(key);
    const links = await listLinks(issue.id);
    return ok(links);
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
    const parsed = linkSchema.safeParse(body);
    if (!parsed.success) return handleError(parsed.error);
    const link = await addLink(issue.id, parsed.data);
    return created({ link });
  } catch (e) {
    return handleError(e);
  }
}




