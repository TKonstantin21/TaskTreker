import { AppError } from "@/lib/errors";
import { parseQuickAdd } from "@/lib/quick-add";
import { quickAddSchema } from "@/lib/validation";
import { createIssue, type IssueDto } from "./issues";
import { findProjectByQuery } from "./projects";
import { getSettings } from "./current-user";

export type QuickAddInput = {
  input: string;
  projectId?: string;
  status?: "BACKLOG" | "TODO";
};

/**
 * Создание задачи одной строкой (SPEC 7.1.8).
 * Разбор строки — в lib/quick-add, здесь только разрешение проекта и запись.
 */
export async function quickAddIssue(raw: QuickAddInput): Promise<IssueDto> {
  const parsed = quickAddSchema.safeParse(raw);
  if (!parsed.success) {
    throw AppError.validation(parsed.error.issues[0]?.message ?? "Некорректный ввод");
  }

  const { input, projectId, status } = parsed.data;
  const result = parseQuickAdd(input);
  if (!result.ok) throw AppError.validation(result.error.message, { input: result.error.message });

  const parsedAdd = result.value;

  // Приоритет проекта: явный выбор -> токен @проект -> проект по умолчанию.
  let targetProjectId = projectId ?? null;

  if (!targetProjectId && parsedAdd.projectQuery) {
    const project = await findProjectByQuery(parsedAdd.projectQuery);
    if (!project) {
      throw AppError.validation(`Проект «${parsedAdd.projectQuery}» не найден`, {
        input: `Проект «${parsedAdd.projectQuery}» не найден`,
      });
    }
    targetProjectId = project.id;
  }

  if (!targetProjectId) {
    const settings = await getSettings();
    targetProjectId = settings.defaultProjectId;
  }

  if (!targetProjectId) {
    throw AppError.validation(
      "Укажите проект: добавьте токен @Название или создайте проект по умолчанию",
      { input: "Не указан проект" },
    );
  }

  return createIssue({
    projectId: targetProjectId,
    title: parsedAdd.title,
    description: parsedAdd.description || undefined,
    type: parsedAdd.type,
    priority: parsedAdd.priority,
    estimateMin: parsedAdd.estimateMin,
    dueDate: parsedAdd.dueDate,
    labels: parsedAdd.labels,
    // Токен `!backlog` принудительно возвращает задачу в бэклог, даже если
    // вызывающая сторона попросила статус TODO (SPEC 6.5).
    status: parsedAdd.forceBacklog ? "BACKLOG" : (status ?? "BACKLOG"),
  });
}





