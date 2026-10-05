import { searchIssues } from "@/server/services/issues";
import { handleError, ok, queryInt, queryValue, requireApiUser } from "../_shared";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireApiUser();
    const url = new URL(request.url);
    const q = queryValue(url.searchParams.get("q")) ?? "";
    const limit = Math.min(queryInt(url.searchParams.get("limit")) ?? 20, 100);
    const issues = await searchIssues(q, limit);
    return ok({ query: q, issues });
  } catch (e) {
    return handleError(e);
  }
}