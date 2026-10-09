"use server";

import { revalidatePath } from "next/cache";
import { AppError } from "@/lib/errors";
import * as sprintsService from "@/server/services/sprints";
import * as timeService from "@/server/services/time-tracking";
import * as reportsService from "@/server/services/reports";
import * as templatesService from "@/server/services/templates";
import * as recurringService from "@/server/services/recurring";
import type { ReportSummary } from "@/lib/reports";
import type {
  CloseSprintInput,
  CreateSprintInput,
  RecurringRuleInput,
  TemplateInput,
  TimeEntryInput,
  UpdateRecurringRuleInput,
  UpdateSprintInput,
} from "@/lib/validation";

/** Результат мутации для клиентских компонентов: ошибка не бросается, а возвращается. */
export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string; fields?: Record<string, string> };

function fail(e: unknown): { ok: false; error: string; code?: string; fields?: Record<string, string> } {
  if (e instanceof AppError) {
    return {
      ok: false,
      error: e.message,
      code: e.code,
      ...(e.fields ? { fields: e.fields } : {}),
    };
  }
  console.error("[action] непредвиденная ошибка", e);
  return { ok: false, error: "Внутренняя ошибка сервера" };
}

function invalidateBoard(key?: string) {
  revalidatePath("/dashboard");
  if (key) {
    revalidatePath(`/projects/${key}`);
    revalidatePath(`/projects/${key}/list`);
  }
}

// ---------- Спринты (SPEC 7.3.1) ----------

export async function actionCreateSprint(input: CreateSprintInput): Promise<ActionResult<sprintsService.SprintDto>> {
  try {
    const sprint = await sprintsService.createSprint(input);
    invalidateBoard(sprint.projectKey);
    return { ok: true, data: sprint };
  } catch (e) {
    return fail(e);
  }
}

export async function actionUpdateSprint(id: string, input: UpdateSprintInput): Promise<ActionResult<sprintsService.SprintDto>> {
  try {
    const sprint = await sprintsService.updateSprint(id, input);
    invalidateBoard(sprint.projectKey);
    return { ok: true, data: sprint };
  } catch (e) {
    return fail(e);
  }
}

export async function actionStartSprint(id: string): Promise<ActionResult<sprintsService.SprintDto>> {
  try {
    const sprint = await sprintsService.startSprint(id);
    invalidateBoard(sprint.projectKey);
    return { ok: true, data: sprint };
  } catch (e) {
    return fail(e);
  }
}

export async function actionCloseSprint(id: string, input: CloseSprintInput): Promise<ActionResult<sprintsService.SprintDto>> {
  try {
    const sprint = await sprintsService.closeSprint(id, input);
    invalidateBoard(sprint.projectKey);
    return { ok: true, data: sprint };
  } catch (e) {
    return fail(e);
  }
}

export async function actionReopenSprint(id: string): Promise<ActionResult<sprintsService.SprintDto>> {
  try {
    const sprint = await sprintsService.reopenSprint(id);
    invalidateBoard(sprint.projectKey);
    return { ok: true, data: sprint };
  } catch (e) {
    return fail(e);
  }
}

export async function actionDeleteSprint(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    await sprintsService.deleteSprint(id);
    invalidateBoard();
    return { ok: true, data: { id } };
  } catch (e) {
    return fail(e);
  }
}

/** Добавить/убрать задачу из спринта (кнопка на странице задачи, drag&drop). */
export async function actionSetIssueSprint(issueKey: string, sprintId: string | null): Promise<ActionResult<null>> {
  try {
    await sprintsService.setIssueSprint(issueKey, sprintId);
    const issue = await import("@/server/services/issues").then((m) => m.getIssueDtoByKey(issueKey));
    invalidateBoard(issue.projectKey);
    revalidatePath(`/tasks/${issueKey}`);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

export async function actionAddIssuesToSprint(
  issueKeys: string[],
  sprintId: string | null,
): Promise<ActionResult<{ updated: number }>> {
  try {
    const result = await sprintsService.addIssuesToSprint(issueKeys, sprintId);
    if (issueKeys.length > 0) {
      const issue = await import("@/server/services/issues").then((m) => m.getIssueDtoByKey(issueKeys[0]));
      invalidateBoard(issue.projectKey);
      for (const key of issueKeys) revalidatePath(`/tasks/${key}`);
    } else {
      invalidateBoard();
    }
    return { ok: true, data: result };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Учёт времени (SPEC 7.3.2) ----------

export async function actionStartTimer(issueKey: string): Promise<ActionResult<timeService.ActiveTimerDto>> {
  try {
    const timer = await timeService.startTimer(issueKey);
    invalidateBoard();
    revalidatePath(`/tasks/${issueKey}`);
    return { ok: true, data: timer };
  } catch (e) {
    return fail(e);
  }
}

export async function actionStopTimer(): Promise<ActionResult<timeService.TimeEntryDto>> {
  try {
    const entry = await timeService.stopTimer();
    invalidateBoard();
    revalidatePath(`/tasks/${entry.issueKey}`);
    return { ok: true, data: entry };
  } catch (e) {
    return fail(e);
  }
}

export async function actionAddTimeEntry(input: TimeEntryInput): Promise<ActionResult<timeService.TimeEntryDto>> {
  try {
    const entry = await timeService.addManualEntry(input);
    invalidateBoard();
    revalidatePath(`/tasks/${entry.issueKey}`);
    return { ok: true, data: entry };
  } catch (e) {
    return fail(e);
  }
}

export async function actionDeleteTimeEntry(entryId: string): Promise<ActionResult<{ id: string }>> {
  try {
    await timeService.deleteTimeEntry(entryId);
    invalidateBoard();
    return { ok: true, data: { id: entryId } };
  } catch (e) {
    return fail(e);
  }
}

export async function actionGetActiveTimer(): Promise<ActionResult<timeService.ActiveTimerDto | null>> {
  try {
    return { ok: true, data: await timeService.getActiveTimer() };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Шаблоны (SPEC 7.3.4) ----------

export async function actionListTemplates(): Promise<ActionResult<templatesService.TemplateDto[]>> {
  try {
    return { ok: true, data: await templatesService.listTemplates() };
  } catch (e) {
    return fail(e);
  }
}

export async function actionCreateTemplate(input: TemplateInput): Promise<ActionResult<templatesService.TemplateDto>> {
  try {
    const template = await templatesService.createTemplate(input);
    revalidatePath("/settings");
    return { ok: true, data: template };
  } catch (e) {
    return fail(e);
  }
}

export async function actionCreateTemplateFromIssue(
  issueKey: string,
  title?: string,
): Promise<ActionResult<templatesService.TemplateDto>> {
  try {
    const template = await templatesService.createTemplateFromIssue(issueKey, title);
    revalidatePath("/settings");
    return { ok: true, data: template };
  } catch (e) {
    return fail(e);
  }
}

export async function actionDeleteTemplate(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    await templatesService.deleteTemplate(id);
    revalidatePath("/settings");
    return { ok: true, data: { id } };
  } catch (e) {
    return fail(e);
  }
}

/** Создать задачу из шаблона: заполняет заголовок, описание, тип, метки. */
export async function actionCreateIssueFromTemplate(
  templateId: string,
  projectId: string,
): Promise<ActionResult<{ key: string }>> {
  try {
    const templates = await templatesService.listTemplates();
    const template = templates.find((item) => item.id === templateId);
    if (!template) throw AppError.notFound("Шаблон");
    const { createIssue } = await import("@/server/services/issues");
    const issue = await createIssue({
      title: template.title,
      description: template.body,
      type: template.type,
      labels: template.labels,
      projectId,
    });
    invalidateBoard(issue.projectKey);
    return { ok: true, data: { key: issue.key } };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Повторяющиеся задачи (SPEC 7.3.5) ----------

export async function actionCreateRecurringRule(
  input: RecurringRuleInput,
): Promise<ActionResult<recurringService.RecurringRuleDto>> {
  try {
    const rule = await recurringService.createRecurringRule(input);
    invalidateBoard(rule.projectKey);
    return { ok: true, data: rule };
  } catch (e) {
    return fail(e);
  }
}

export async function actionUpdateRecurringRule(
  id: string,
  input: UpdateRecurringRuleInput,
): Promise<ActionResult<recurringService.RecurringRuleDto>> {
  try {
    const rule = await recurringService.updateRecurringRule(id, input);
    invalidateBoard(rule.projectKey);
    return { ok: true, data: rule };
  } catch (e) {
    return fail(e);
  }
}

export async function actionDeleteRecurringRule(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    await recurringService.deleteRecurringRule(id);
    invalidateBoard();
    return { ok: true, data: { id } };
  } catch (e) {
    return fail(e);
  }
}

/** Ленивое создание просроченных повторов (вызывается при открытии доски). */
export async function actionSpawnRecurring(
  projectId?: string,
): Promise<ActionResult<{ created: string[]; autoCompleted: string[] }>> {
  try {
    const result = await recurringService.spawnDueRecurring(projectId);
    if (result.created.length > 0) invalidateBoard();
    return { ok: true, data: result };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Отчёты (SPEC 7.3.3) ----------

export async function actionGetReport(query: unknown): Promise<ActionResult<ReportSummary>> {
  try {
    const report = await reportsService.getReportSummary(query);
    return { ok: true, data: report };
  } catch (e) {
    return fail(e);
  }
}
