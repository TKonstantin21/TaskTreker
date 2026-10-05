import { createProjectSchema } from "@/lib/validation";
import { createProject, listProjects } from "@/server/services/projects";
import { created, handleError, ok, queryValue, requireApiUser } from "../_shared";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireApiUser();
    const url = new URL(request.url);
    const includeArchived = queryValue(url.searchParams.get("includeArchived")) === "true";
    const projects = await listProjects({ includeArchived });
    return ok({ projects });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(request: Request) {
  try {
    await requireApiUser();
    const body: unknown = await request.json();
    const parsed = createProjectSchema.safeParse(body);
    if (!parsed.success) return handleError(parsed.error);
    const project = await createProject(parsed.data);
    return created({ project });
  } catch (e) {
    return handleError(e);
  }
}