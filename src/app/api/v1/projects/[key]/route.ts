import { updateProjectSchema } from "@/lib/validation";
import { deleteProject, getProjectByKey, setProjectArchived, updateProject } from "@/server/services/projects";
import { handleError, ok, queryValue, requireApiUser } from "../../_shared";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ key: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { key } = await params;
    const project = await getProjectByKey(key);
    return ok({ project });
  } catch (e) {
    return handleError(e);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { key } = await params;
    const project = await getProjectByKey(key);
    const body: unknown = await request.json();

    // Архивирование — флагом, чтобы не тащить его в общую схему обновления.
    if (
      typeof body === "object" &&
      body !== null &&
      "archived" in body &&
      typeof (body as { archived: unknown }).archived === "boolean"
    ) {
      const { archived } = body as { archived: boolean };
      const updated = await setProjectArchived(project.id, archived);
      return ok({ project: updated });
    }

    const parsed = updateProjectSchema.safeParse(body);
    if (!parsed.success) return handleError(parsed.error);

    const updated = await updateProject(project.id, parsed.data);
    return ok({ project: updated });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { key } = await params;
    const project = await getProjectByKey(key);
    const url = new URL(request.url);
    const confirmKey = queryValue(url.searchParams.get("confirm")) ?? "";
    await deleteProject(project.id, confirmKey);
    return ok({ key: project.key, deleted: true });
  } catch (e) {
    return handleError(e);
  }
}