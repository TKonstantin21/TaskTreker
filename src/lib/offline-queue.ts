import { z } from "zod";

/**
 * Очередь офлайн-изменений (SPEC, этап 4: PWA, офлайн-режим «просмотр доски»
 * с очередью изменений).
 *
 * Пока соединения нет, мутации не теряются: они складываются в очередь и
 * воспроизводятся при появлении сети. Здесь — только чистая логика (типы,
 * слияние, сериализация), без DOM и сети, поэтому её покрывают unit-тесты.
 * Хранение (localStorage) и воспроизведение (Server Actions) живут в
 * клиентском слое — `src/lib/offline-store.ts` и
 * `src/components/offline/offline-provider.tsx`.
 */

/** Перенос карточки: статус и соседи, между которыми её бросили. */
export type MoveOp = {
  kind: "move";
  id: string;
  issueKey: string;
  status: string;
  beforeId: string | null;
  afterId: string | null;
  createdAt: number;
};

/** Добавление задачи в спринт перетаскиванием на панель. */
export type SprintOp = {
  kind: "sprint";
  id: string;
  issueKey: string;
  sprintId: string;
  createdAt: number;
};

/** Создание задачи строкой быстрого ввода. */
export type CreateOp = {
  kind: "create";
  id: string;
  input: string;
  projectId?: string;
  createdAt: number;
};

/** Комментарий, набранный без сети: отправляется тем же Server Action'ом. */
export type CommentOp = {
  kind: "comment";
  id: string;
  issueKey: string;
  body: string;
  createdAt: number;
};

export type OfflineOp = MoveOp | SprintOp | CreateOp | CommentOp;

export type MoveOpInput = Omit<MoveOp, "kind" | "id" | "createdAt">;
export type SprintOpInput = Omit<SprintOp, "kind" | "id" | "createdAt">;
export type CreateOpInput = Omit<CreateOp, "kind" | "id" | "createdAt">;
export type CommentOpInput = Omit<CommentOp, "kind" | "id" | "createdAt">;

let sequence = 0;

/**
 * Идентификатор операции. `crypto.randomUUID` есть не везде (и недоступен
 * вне защищённого контекста), поэтому основной путь — счётчик + время +
 * случайный хвост: этого достаточно, чтобы различать операции в рамках
 * одной вкладки и переживать перезагрузку.
 */
export function createOpId(now: number = Date.now(), random: () => number = Math.random): string {
  sequence = (sequence + 1) % 0xffffff;
  const suffix = Math.floor(random() * 0xffffff).toString(36);
  return `op-${now.toString(36)}-${sequence.toString(36)}-${suffix}`;
}

/**
 * Ключ слияния: несколько изменений одного и того же «атома» схлопываются в
 * последнее. Перенос и добавление в спринт одного и того же issue — разные
 * ключи и сосуществуют; создание задачи и комментарии никогда не сливается
 * (каждое — отдельное действие).
 */
function coalesceKey(op: OfflineOp): string | null {
  if (op.kind === "move") return `move:${op.issueKey}`;
  if (op.kind === "sprint") return `sprint:${op.issueKey}`;
  return null;
}

/**
 * Добавляет операцию в очередь. Изменения одного issue вытесняют друг друга
 * (последнее состояние побеждает), новые операции встают в конец — порядок
 * воспроизведения совпадает с порядком действий пользователя.
 */
export function enqueue(queue: OfflineOp[], op: OfflineOp): OfflineOp[] {
  const key = coalesceKey(op);
  if (key === null) return [...queue, op];
  return [...queue.filter((item) => coalesceKey(item) !== key), op];
}

/** Убирает операцию по id (после успешного воспроизведения). */
export function removeOp(queue: OfflineOp[], id: string): OfflineOp[] {
  return queue.filter((op) => op.id !== id);
}

/** Число отложенных изменений — для бейджа и баннера «офлайн». */
export function pendingCount(queue: OfflineOp[]): number {
  return queue.length;
}

/** Человекочитаемое описание операции для тостов и списка очереди. */
export function opLabel(op: OfflineOp): string {
  if (op.kind === "move") return `${op.issueKey}: смена статуса`;
  if (op.kind === "sprint") return `${op.issueKey}: добавление в спринт`;
  if (op.kind === "comment") return `${op.issueKey}: комментарий`;
  const firstLine = op.input.split("\n", 1)[0]?.trim() ?? "";
  return firstLine.length > 0 ? `Новая задача: ${firstLine}` : "Новая задача";
}

// ---------- Сериализация ----------

const moveOpSchema = z.object({
  kind: z.literal("move"),
  id: z.string().min(1),
  issueKey: z.string().min(1),
  status: z.string().min(1),
  beforeId: z.string().nullable(),
  afterId: z.string().nullable(),
  createdAt: z.number(),
});

const sprintOpSchema = z.object({
  kind: z.literal("sprint"),
  id: z.string().min(1),
  issueKey: z.string().min(1),
  sprintId: z.string().min(1),
  createdAt: z.number(),
});

const createOpSchema = z.object({
  kind: z.literal("create"),
  id: z.string().min(1),
  input: z.string().min(1),
  projectId: z.string().optional(),
  createdAt: z.number(),
});

const commentOpSchema = z.object({
  kind: z.literal("comment"),
  id: z.string().min(1),
  issueKey: z.string().min(1),
  body: z.string().min(1),
  createdAt: z.number(),
});

const offlineOpSchema = z.discriminatedUnion("kind", [
  moveOpSchema,
  sprintOpSchema,
  createOpSchema,
  commentOpSchema,
]);

export function serializeQueue(queue: OfflineOp[]): string {
  return JSON.stringify(queue);
}

/**
 * Разбирает очередь из хранилища. Битые данные не роняют приложение:
 * строка с невалидным JSON даёт пустую очередь, отдельные повреждённые
 * операции отбрасываются, валидные сохраняются.
 */
export function parseQueue(raw: string | null | undefined): OfflineOp[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];

  const result: OfflineOp[] = [];
  for (const item of data) {
    const parsed = offlineOpSchema.safeParse(item);
    if (parsed.success) result.push(parsed.data);
  }
  return result;
}
