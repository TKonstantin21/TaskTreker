import { createSprintSchema } from "@/lib/validation";
import { createSprint, listSprints } from "@/server/services/sprints";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { created, handleError, ok, queryValue, requireApiUser } from "../_shared";

export const dynamic = "force-dynamic";

/** GET /api/v1/sprints?project=KEY — спринты проекта (SPEC 9). */
export async function GET(request: Request) {
  try {
    await requireApiUser();
    const url = new URL(request.url);
    const projectKey = queryValue(url.searchParams.get("project"));
    if (!projectKey) throw AppError.validation("Параметр project обязателен", { project: "Укажите ключ проекта" });

    const project = await prisma.project.findUnique({ where: { key: projectKey.toUpperCase() } });
    if (!project) throw AppError.notFound(`Проект ${projectKey.toUpperCase()}`);

    const sprints = await listSprints(project.id);
    return ok({ sprints });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(request: Request) {
  try {
    await requireApiUser();
    const body: unknown = await request.json();
    const parsed = createSprintSchema.safeParse(body);
    if (!parsed.success) return handleError(parsed.error);
    const sprint = await createSprint(parsed.data);
    return created({ sprint });
  } catch (e) {
    return handleError(e);
  }
}
