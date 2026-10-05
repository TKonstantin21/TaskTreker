import { prisma } from "@/lib/db";
import { buildPrompt, type BuildPromptOptions, type PromptIssue, type PromptProject } from "@/lib/prompt";
import { getIssueByKey, type IssueRecord } from "./issues";

/** Проекция задачи на контракт генератора промпта. */
export function toPromptIssue(issue: IssueRecord): PromptIssue {
  return {
    key: issue.key,
    title: issue.title,
    description: issue.description,
    type: issue.type,
    status: issue.status,
    priority: issue.priority,
    estimateMin: issue.estimateMin,
    dueDate: issue.dueDate,
    checklist: issue.checklist.map((item) => ({ text: item.text, done: item.done })),
  };
}

export function toPromptProject(project: {
  key: string;
  name: string;
  repoUrl: string | null;
  stackNotes: string | null;
}): PromptProject {
  return {
    key: project.key,
    name: project.name,
    repoUrl: project.repoUrl,
    stackNotes: project.stackNotes,
  };
}

/**
 * Промпт задачи (SPEC 7.1.9) — основное действие продукта.
 * Серверная обёртка над чистой функцией buildPrompt.
 */
export async function getIssuePrompt(
  key: string,
  options: BuildPromptOptions = {},
): Promise<{ prompt: string; issueKey: string }> {
  const issue = await getIssueByKey(key);

  const project = await prisma.project.findUnique({
    where: { id: issue.projectId },
    select: { key: true, name: true, repoUrl: true, stackNotes: true },
  });
  if (!project) throw new Error("Проект задачи не найден");

  return {
    prompt: buildPrompt(toPromptIssue(issue), toPromptProject(project), options),
    issueKey: issue.key,
  };
}

