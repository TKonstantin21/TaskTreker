import { updateSprintSchema } from "@/lib/validation";
import { deleteSprint, getSprintById, updateSprint } from "@/server/services/sprints";
import { handleError, ok, requireApiUser } from "../../_shared";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { id } = await params;
    const sprint = await getSprintById(id);
    return ok({ sprint });
  } catch (e) {
    return handleError(e);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { id } = await params;
    const body: unknown = await request.json();
    const parsed = updateSprintSchema.safeParse(body);
    if (!parsed.success) return handleError(parsed.error);
    const sprint = await updateSprint(id, parsed.data);
    return ok({ sprint });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(_request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { id } = await params;
    await deleteSprint(id);
    return ok({ deleted: true });
  } catch (e) {
    return handleError(e);
  }
}
