import { timerActionSchema } from "@/lib/validation";
import { getActiveTimer, startTimer, stopTimer } from "@/server/services/time-tracking";
import { handleError, ok, requireApiUser } from "../../../_shared";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ key: string }> };

/**
 * POST /api/v1/issues/:key/timer { action: "start" | "stop" } (SPEC 9).
 * Остановка не привязана к задаче: таймер один на пользователя.
 */
export async function POST(request: Request, { params }: Params) {
  try {
    await requireApiUser();
    const { key } = await params;
    const body: unknown = await request.json().catch(() => ({}));
    const parsed = timerActionSchema.safeParse(body);
    if (!parsed.success) return handleError(parsed.error);

    if (parsed.data.action === "start") {
      const timer = await startTimer(key);
      return ok({ timer });
    }
    const entry = await stopTimer();
    return ok({ entry });
  } catch (e) {
    return handleError(e);
  }
}

/** GET — активный таймер пользователя. */
export async function GET() {
  try {
    await requireApiUser();
    const timer = await getActiveTimer();
    return ok({ timer });
  } catch (e) {
    return handleError(e);
  }
}
