import { listActivity } from "@/server/services/activity";
import { getIssueDtoByKey } from "@/server/services/issues";
import { handleError, ok, requireApiUser } from "../../../_shared";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ key: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { key } = await params;
    const issue = await getIssueDtoByKey(key);
    const activity = await listActivity(issue.id);
    return ok({ activity });
  } catch (e) {
    return handleError(e);
  }
}




