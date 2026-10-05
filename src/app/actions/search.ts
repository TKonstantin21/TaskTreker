"use server";

import { searchIssues as searchIssuesService } from "@/server/services/issues";
import { AppError } from "@/lib/errors";

export type SearchHit = {
  id: string;
  key: string;
  title: string;
  projectKey: string;
  status: "BACKLOG" | "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE" | "CANCELED";
  type: "TASK" | "FEATURE" | "BUG" | "CHORE";
};

/** Поиск для диалога по `/`. Ошибки не бросаем — отдаём пустой результат. */
export async function searchIssues(query: string, limit = 15): Promise<SearchHit[]> {
  try {
    const issues = await searchIssuesService(query, limit);
    return issues.map((issue) => ({
      id: issue.id,
      key: issue.key,
      title: issue.title,
      projectKey: issue.projectKey,
      status: issue.status,
      type: issue.type,
    }));
  } catch (e) {
    if (e instanceof AppError) return [];
    console.error("[search] ошибка поиска", e);
    return [];
  }
}