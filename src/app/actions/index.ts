"use server";

import { revalidatePath } from "next/cache";
import { AppError } from "@/lib/errors";
import * as projectsService from "@/server/services/projects";
import * as issuesService from "@/server/services/issues";
import * as labelsService from "@/server/services/labels";
import * as quickAddService from "@/server/services/quick-add";
import * as promptsService from "@/server/services/prompts";
import * as commentsService from "@/server/services/comments";
import * as linksService from "@/server/services/links";
import { updateSettings, getCurrentUser } from "@/server/services/current-user";
import type { CreateProjectInput, UpdateProjectInput, UpdateIssueInput } from "@/lib/validation";

/** Результат мутации для клиентских компонентов: ошибка не бросается, а возвращается. */
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: string; fields?: Record<string, string> };

function fail(e: unknown): { ok: false; error: string; fields?: Record<string, string> } {
  if (e instanceof AppError) {
    return { ok: false, error: e.message, ...(e.fields ? { fields: e.fields } : {}) };
  }
  console.error("[action] непредвиденная ошибка", e);
  return { ok: false, error: "Внутренняя ошибка сервера" };
}

function invalidate(paths: string[]) {
  for (const path of paths) revalidatePath(path);
}

// ---------- Проекты ----------

export async function actionCreateProject(input: CreateProjectInput): Promise<ActionResult<projectsService.ProjectListItem>> {
  try {
    const project = await projectsService.createProject(input);
    invalidate(["/dashboard", "/"]);
    return { ok: true, data: project };
  } catch (e) {
    return fail(e);
  }
}

export async function actionUpdateProject(
  id: string,
  input: UpdateProjectInput,
): Promise<ActionResult<{ id: string }>> {
  try {
    await projectsService.updateProject(id, input);
    invalidate(["/dashboard", "/"]);
    return { ok: true, data: { id } };
  } catch (e) {
    return fail(e);
  }
}

export async function actionSetProjectArchived(
  id: string,
  archived: boolean,
): Promise<ActionResult<{ id: string; archived: boolean }>> {
  try {
    await projectsService.setProjectArchived(id, archived);
    invalidate(["/dashboard", "/"]);
    return { ok: true, data: { id, archived } };
  } catch (e) {
    return fail(e);
  }
}

export async function actionDeleteProject(
  id: string,
  confirmKey: string,
): Promise<ActionResult<{ id: string }>> {
  try {
    await projectsService.deleteProject(id, confirmKey);
    invalidate(["/dashboard", "/"]);
    return { ok: true, data: { id } };
  } catch (e) {
    return fail(e);
  }
}

export async function actionReorderProjects(orderedIds: string[]): Promise<ActionResult<null>> {
  try {
    await projectsService.reorderProjects(orderedIds);
    invalidate(["/dashboard"]);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Задачи ----------

export async function actionCreateIssue(
  input: Parameters<typeof issuesService.createIssue>[0],
): Promise<ActionResult<issuesService.IssueDto>> {
  try {
    const issue = await issuesService.createIssue(input);
    invalidate(["/dashboard"]);
    return { ok: true, data: issue };
  } catch (e) {
    return fail(e);
  }
}

export async function actionQuickAdd(
  input: quickAddService.QuickAddInput,
): Promise<ActionResult<issuesService.IssueDto>> {
  try {
    const issue = await quickAddService.quickAddIssue(input);
    invalidate(["/dashboard"]);
    return { ok: true, data: issue };
  } catch (e) {
    return fail(e);
  }
}

export async function actionUpdateIssue(
  key: string,
  patch: UpdateIssueInput,
): Promise<ActionResult<issuesService.IssueDto>> {
  try {
    const issue = await issuesService.updateIssueByKey(key, patch);
    invalidate([`/tasks/${issue.key}`, "/dashboard"]);
    return { ok: true, data: issue };
  } catch (e) {
    return fail(e);
  }
}

export async function actionMoveIssue(
  key: string,
  status: string,
  position: number,
): Promise<ActionResult<issuesService.IssueDto>> {
  try {
    const issue = await issuesService.moveIssue(
      key,
      status as Parameters<typeof issuesService.moveIssue>[1],
      position,
    );
    invalidate(["/dashboard"]);
    return { ok: true, data: issue };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Перенос карточки по идентификаторам соседей: позицию считает сервер,
 * поэтому клиент не знает про дробные числа и нормализацию колонки.
 */
export async function actionMoveIssueToNeighbours(
  key: string,
  status: string,
  beforeId: string | null,
  afterId: string | null,
): Promise<ActionResult<issuesService.IssueDto>> {
  try {
    const issue = await issuesService.getIssueByKey(key);
    const typedStatus = status as Parameters<typeof issuesService.moveIssue>[1];
    const position = await issuesService.positionForDrop(
      issue.projectId,
      typedStatus,
      beforeId,
      afterId,
      issue.id,
    );
    const moved = await issuesService.moveIssue(key, typedStatus, position);
    invalidate(["/dashboard"]);
    return { ok: true, data: moved };
  } catch (e) {
    return fail(e);
  }
}

export async function actionDeleteIssue(key: string): Promise<ActionResult<{ key: string }>> {
  try {
    await issuesService.deleteIssueByKey(key);
    invalidate(["/dashboard"]);
    return { ok: true, data: { key } };
  } catch (e) {
    return fail(e);
  }
}

export async function actionBulkUpdateIssues(
  keys: string[],
  patch: UpdateIssueInput,
): Promise<ActionResult<{ updated: number }>> {
  try {
    const result = await issuesService.bulkUpdateIssues(keys, patch);
    invalidate(["/dashboard"]);
    return { ok: true, data: result };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Метки ----------

export async function actionCreateLabel(input: { name: string; color?: string }): Promise<ActionResult<labelsService.LabelDto>> {
  try {
    const label = await labelsService.createLabel(input);
    invalidate(["/dashboard"]);
    return { ok: true, data: label };
  } catch (e) {
    return fail(e);
  }
}

export async function actionUpdateLabel(
  id: string,
  input: { name?: string; color?: string },
): Promise<ActionResult<labelsService.LabelDto>> {
  try {
    const label = await labelsService.updateLabel(id, input);
    invalidate(["/dashboard"]);
    return { ok: true, data: label };
  } catch (e) {
    return fail(e);
  }
}

export async function actionDeleteLabel(id: string): Promise<ActionResult<{ name: string; detached: number }>> {
  try {
    const result = await labelsService.deleteLabel(id);
    invalidate(["/dashboard"]);
    return { ok: true, data: result };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Представления и настройки ----------

export async function actionSaveView(name: string, filters: unknown): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await getCurrentUser();
    const view = await labelsService.createSavedView(user.id, name, filters);
    invalidate(["/dashboard"]);
    return { ok: true, data: { id: view.id } };
  } catch (e) {
    return fail(e);
  }
}

export async function actionDeleteView(id: string): Promise<ActionResult<{ name: string }>> {
  try {
    const user = await getCurrentUser();
    const result = await labelsService.deleteSavedView(user.id, id);
    invalidate(["/dashboard"]);
    return { ok: true, data: result };
  } catch (e) {
    return fail(e);
  }
}

export async function actionUpdateSettings(patch: {
  theme?: "system" | "light" | "dark";
  compactCards?: boolean;
  boardSort?: string;
  defaultProjectId?: string | null;
}): Promise<ActionResult<null>> {
  try {
    await updateSettings(patch);
    invalidate(["/settings", "/dashboard", "/"]);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Промпты ----------

export async function actionGetPrompt(key: string): Promise<ActionResult<{ prompt: string }>> {
  try {
    const { prompt } = await promptsService.getIssuePrompt(key);
    return { ok: true, data: { prompt } };
  } catch (e) {
    return fail(e);
  }
}
// ---------- Comments ----------

export async function actionAddComment(key: string, body: string): Promise<ActionResult<{ id: string }>> {
  try {
    const user = await getCurrentUser();
    const issue = await issuesService.getIssueDtoByKey(key);
    const c = await commentsService.addComment(issue.id, { body }, user.email ?? "system");
    revalidatePath(`/tasks/${key}`);
    return { ok: true, data: { id: c.id } };
  } catch (e) {
    return fail(e);
  }
}

export async function actionDeleteComment(key: string, commentId: string): Promise<ActionResult<null>> {
  try {
    
    await commentsService.deleteComment(commentId);
    revalidatePath(`/tasks/${key}`);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Links ----------

export async function actionAddLink(key: string, toKey: string, type: 'BLOCKS'|'BLOCKED_BY'|'RELATES_TO'|'DUPLICATES'): Promise<ActionResult<{ id: string }>> {
  try {
    const issue = await issuesService.getIssueDtoByKey(key);
    await issuesService.getIssueDtoByKey(toKey);
    const l = await linksService.addLink(issue.id, { toKey, type });
    revalidatePath(`/tasks/${key}`);
    return { ok: true, data: { id: l.id } };
  } catch (e) {
    return fail(e);
  }
}

export async function actionDeleteLink(key: string, linkId: string): Promise<ActionResult<null>> {
  try {
    await linksService.deleteLink(linkId);
    revalidatePath(`/tasks/${key}`);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}




















