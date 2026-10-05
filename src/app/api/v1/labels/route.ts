import { createLabelSchema } from "@/lib/validation";
import { createLabel, listLabels } from "@/server/services/labels";
import { created, handleError, ok, requireApiUser } from "../_shared";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireApiUser();
    const labels = await listLabels();
    return ok({ labels });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(request: Request) {
  try {
    await requireApiUser();
    const body: unknown = await request.json();
    const parsed = createLabelSchema.safeParse(body);
    if (!parsed.success) return handleError(parsed.error);
    const label = await createLabel(parsed.data);
    return created({ label });
  } catch (e) {
    return handleError(e);
  }
}