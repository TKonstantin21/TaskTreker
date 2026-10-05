import { deleteLink } from "@/server/services/links";
import { handleError, ok, requireApiUser } from "../../_shared";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(_request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { id } = await params;
    await deleteLink(id);
    return ok({ id, deleted: true });
  } catch (e) {
    return handleError(e);
  }
}
