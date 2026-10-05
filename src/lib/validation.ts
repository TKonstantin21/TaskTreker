import { z } from "zod";
import { ISSUE_STATUSES, ISSUE_TYPES, PRIORITIES } from "./constants";

/**
 * Единая валидация входа (SPEC 5.3/5.4): enum'ы и лимиты берутся из
 * constants.ts, чтобы схемы, UI и Prisma-модель не расходились.
 */

// ---------- Вспомогательные схемы ----------

/**
 * Список значений enum из query/DTO: принимает и массив, и строку через
 * запятую, приводит к верхнему регистру и отбрасывает неизвестные значения —
 * опечатка в фильтре не должна ронять весь запрос.
 */
function enumList<T extends string>(values: readonly T[]) {
  return z.preprocess(
    (raw) => {
      const source: unknown[] = Array.isArray(raw)
        ? raw
        : typeof raw === "string"
          ? raw.split(",")
          : raw === undefined || raw === null
            ? []
            : [raw];
      return source
        .map((item) => (typeof item === "string" ? item.trim().toUpperCase() : ""))
        .filter((item): item is T => (values as readonly string[]).includes(item));
    },
    z.array(z.enum(values as unknown as [T, ...T[]])),
  );
}

/** Список строк (метки): trim, пустые элементы отбрасываются. Регистр сохраняется. */
const stringList = z.preprocess(
  (raw) => {
    const source: unknown[] = Array.isArray(raw)
      ? raw
      : typeof raw === "string"
        ? raw.split(",")
        : raw === undefined || raw === null
          ? []
          : [raw];
    return source
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter((item) => item !== "");
  },
  z.array(z.string().min(1)),
);

/** Пустая строка из формы — это «нет значения» (null), а не "". */
const clearEmpty = (value: string | null | undefined) => (value === "" ? null : value);

/**
 * Дедлайн: ISO-строка, объект Date или пусто. Пустая строка и null означают
 * сброс дедлайна; undefined — поле не трогаем. На выходе — только строка | null | undefined,
 * потому что `new Date()` в сервисах принимает строку.
 */
const dueDateField = z
  .union([z.string(), z.date()])
  .nullish()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null || value === "") return null;
    return value instanceof Date ? value.toISOString() : value;
  });

// ---------- Проекты (SPEC 7.1.2) ----------

/** Ключ проекта — те же правила, что у labels.isValidProjectKey (SPEC 6.1). */
export const projectKeySchema = z
  .string()
  .trim()
  .min(2, "Ключ проекта должен содержать минимум 2 символа")
  .max(8, "Ключ проекта не должен превышать 8 символов")
  .regex(/^[A-Z][A-Z0-9]*$/, "Ключ проекта: заглавные буквы и цифры, начинается с буквы");

const projectColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Цвет проекта должен быть в формате #RRGGBB");

export const createProjectSchema = z.object({
  name: z.string().trim().min(1, "Название проекта обязательно").max(100, "Название проекта слишком длинное"),
  key: projectKeySchema,
  description: z.string().trim().max(500, "Описание проекта слишком длинное").nullish().transform(clearEmpty),
  color: projectColorSchema.default("#6366f1"),
  repoUrl: z.string().trim().max(300, "Путь к репозиторию слишком длинный").nullish().transform(clearEmpty),
  stackNotes: z.string().trim().max(2000, "Описание стека слишком длинное").nullish().transform(clearEmpty),
  wipLimit: z.number().int().min(1, "WIP-лимит не может быть меньше 1").max(999, "WIP-лимит слишком большой").nullish(),
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(1, "Название проекта обязательно").max(100, "Название проекта слишком длинное").optional(),
  key: projectKeySchema.optional(),
  description: z.string().trim().max(500, "Описание проекта слишком длинное").nullish().transform(clearEmpty),
  color: projectColorSchema.optional(),
  repoUrl: z.string().trim().max(300, "Путь к репозиторию слишком длинный").nullish().transform(clearEmpty),
  stackNotes: z.string().trim().max(2000, "Описание стека слишком длинное").nullish().transform(clearEmpty),
  wipLimit: z.number().int().min(1, "WIP-лимит не может быть меньше 1").max(999, "WIP-лимит слишком большой").nullish(),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

// ---------- Задачи (SPEC 5.3, 6.2) ----------

export const issueTypeSchema = z.enum(ISSUE_TYPES);
export const issueStatusSchema = z.enum(ISSUE_STATUSES);
export const prioritySchema = z.enum(PRIORITIES);

const checklistItemSchema = z.object({
  text: z.string().trim().min(1, "Пустой пункт чек-листа").max(500, "Пункт чек-листа слишком длинный"),
  done: z.boolean().default(false),
  position: z.number().int().min(0).optional(),
});

const titleField = z.string().trim().min(1, "Название задачи обязательно").max(200, "Название задачи слишком длинное");

const issueFields = {
  description: z
    .string()
    .max(5000, "Описание задачи слишком длинное")
    .nullish()
    .transform(clearEmpty),
  type: issueTypeSchema.optional(),
  status: issueStatusSchema.optional(),
  priority: prioritySchema.optional(),
  labels: z.array(z.string().trim().min(1)).max(20, "Слишком много меток").optional(),
  estimateMin: z
    .number()
    .int("Оценка должна быть целым числом минут")
    .min(0, "Оценка не может быть отрицательной")
    .max(60000, "Оценка слишком большая")
    .nullish(),
  dueDate: dueDateField,
  checklist: z.array(checklistItemSchema).max(200, "Слишком много пунктов чек-листа").optional(),
};

export const createIssueSchema = z.object({
  title: titleField,
  ...issueFields,
  projectId: z.string().min(1, "Укажите проект"),
});

export const updateIssueSchema = z.object({
  title: titleField.optional(),
  ...issueFields,
});

export type CreateIssueInput = z.infer<typeof createIssueSchema>;
export type UpdateIssueInput = z.infer<typeof updateIssueSchema>;

// ---------- Фильтры доски/списка (SPEC 7.1.4) ----------

const SORT_VALUES = ["manual", "priority", "dueDate", "updatedAt", "createdAt", "key"] as const;
const DUE_VALUES = ["overdue", "today", "week", "none"] as const;

export const issueFilterSchema = z.object({
  projectId: z.string().min(1).optional(),
  statuses: enumList(ISSUE_STATUSES),
  priorities: enumList(PRIORITIES),
  types: enumList(ISSUE_TYPES),
  labels: stringList,
  labelMode: z.preprocess((raw) => (raw === "all" ? "all" : "any"), z.enum(["any", "all"])),
  search: z.preprocess((raw) => (typeof raw === "string" ? raw.trim() : ""), z.string()),
  due: z.preprocess(
    (raw) => ((DUE_VALUES as readonly string[]).includes(raw as string) ? raw : ""),
    z.enum(["", ...DUE_VALUES]),
  ),
  sort: z.preprocess(
    (raw) => ((SORT_VALUES as readonly string[]).includes(raw as string) ? raw : "manual"),
    z.enum(SORT_VALUES),
  ),
  limit: z.coerce.number().int().min(1, "Лимит должен быть больше нуля").max(1000, "Лимит слишком большой").default(50),
  cursor: z.string().min(1).optional(),
});

export type IssueFilter = z.infer<typeof issueFilterSchema>;

// ---------- Метки ----------

const labelColorSchema = z.preprocess(
  (raw) => (raw === "" || raw === null ? undefined : raw),
  z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/, "Цвет метки должен быть в формате #RRGGBB").optional(),
);

export const createLabelSchema = z.object({
  name: z.string().trim().min(1, "Название метки обязательно").max(50, "Название метки слишком длинное"),
  color: labelColorSchema,
});

export const updateLabelSchema = z.object({
  name: z.string().trim().min(1, "Название метки обязательно").max(50, "Название метки слишком длинное").optional(),
  color: labelColorSchema,
});

export type CreateLabelInput = z.infer<typeof createLabelSchema>;
export type UpdateLabelInput = z.infer<typeof updateLabelSchema>;

// ---------- Быстрое добавление (SPEC 7.1.8) ----------

export const quickAddSchema = z.object({
  input: z.string().trim().min(1, "Введите текст задачи"),
  projectId: z.string().min(1).optional(),
  status: z.enum(["BACKLOG", "TODO"]).optional(),
});

// ---------- Комментарии и связи ----------

export const commentSchema = z.object({
  body: z.string().trim().min(1, "Комментарий не может быть пустым").max(5000, "Комментарий слишком длинный"),
});

export const linkSchema = z.object({
  toKey: z.string().trim().min(1, "Укажите задачу для связи"),
  type: z.enum(["BLOCKS", "BLOCKED_BY", "RELATES_TO", "DUPLICATES"]),
});

export const idempotencyKeySchema = z.string().uuid().optional();

export type CommentInput = z.infer<typeof commentSchema>;
export type LinkInput = z.infer<typeof linkSchema>;

/** Первая ошибка каждого поля — в формат поля формы (SPEC 6.3). */
export function zodFields(error: import("zod").ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_root";
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}
