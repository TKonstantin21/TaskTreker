import { closeSprintSchema } from "@/lib/validation";
import { closeSprint, reopenSprint, startSprint } from "@/server/services/sprints";
import { handleError, ok, requireApiUser } from "../../../_shared";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** POST { action: "start" | "close" | "reopen", decision? } (SPEC 9). */
export async function POST(request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { id } = await params;
    const body: unknown = await request.json().catch(() => ({}));
    const action =
      typeof body === "object" && body !== null && "action" in body
        ? (body as { action?: unknown }).action
        : undefined;

    if (action === "start") {
      const sprint = await startSprint(id);
      return ok({ sprint });
    }
    if (action === "reopen") {
      const sprint = await reopenSprint(id);
      return ok({ sprint });
    }
    if (action === "close") {
      const parsed = closeSprintSchema.safeParse(body);
      if (!parsed.success) return handleError(parsed.error);
      const sprint = await closeSprint(id, parsed.data);
      return ok({ sprint });
    }
    return handleError(new Error("unknown action"));
  } catch (e) {
    return handleError(e);
  }
}
