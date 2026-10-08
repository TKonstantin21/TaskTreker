/**
 * Генерирует docs/API.md из Zod-схем приложения.
 *
 * SPEC 12: «docs/API.md — актуальная OpenAPI-схема (генерируется из Zod-схем,
 * не пишется руками)». Файл перезаписывается целиком, поэтому правки вручную
 * не сохранятся — меняйте схемы в src/lib/validation.ts и перезапускайте скрипт.
 *
 * Запуск: `npm run docs:api`.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";

import { zodToJsonSchema } from "zod-to-json-schema";

import { SESSION_COOKIE } from "../src/lib/auth-constants";
import { CLOSE_DECISIONS } from "../src/lib/sprints";
import {
  closeSprintSchema,
  commentSchema,
  createIssueSchema,
  createLabelSchema,
  createProjectSchema,
  createSprintSchema,
  issueFilterSchema,
  linkSchema,
  quickAddSchema,
  timerActionSchema,
  updateIssueSchema,
  updateLabelSchema,
  updateProjectSchema,
  updateSprintSchema,
} from "../src/lib/validation";

type Json = Record<string, unknown>;

type Param = {
  name: string;
  in: "path" | "query";
  required: boolean;
  description: string;
  schema: Json;
};

type Endpoint = {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  tag: string;
  summary: string;
  /** Форма ответа для таблицы и description успешной операции. */
  response: string;
  /** Публичный эндпоинт без сессии (по умолчанию требуется cookie). */
  auth?: boolean;
  status?: 200 | 201;
  contentType?: string;
  successSchema?: Json;
  /** Имя схемы тела запроса или список альтернатив (oneOf). */
  body?: string | string[];
  params?: Param[];
  extraResponses?: Record<string, Json>;
};

/** Зеркало STATUS_BY_CODE из src/lib/errors.ts (коды ошибок API). */
const ERROR_STATUS: Record<string, number> = {
  VALIDATION_FAILED: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INVALID_TRANSITION: 422,
  PROJECT_ARCHIVED: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

// ---------------------------------------------------------------- схемы

function asJson(value: unknown): Json {
  return value as Json;
}

/** JSON-схема из Zod-схемы без служебного $schema (в OpenAPI он не нужен). */
function jsonSchema(schema: Parameters<typeof zodToJsonSchema>[0]): Json {
  const cleaned: Json = { ...asJson(zodToJsonSchema(schema)) };
  delete cleaned.$schema;
  return cleaned;
}

function props(schema: Json): Json {
  return schema.properties ? asJson(schema.properties) : {};
}

function enumValues(source: Json): string[] {
  if (!Array.isArray(source.enum)) return [];
  return source.enum.filter((value): value is string => typeof value === "string");
}

/** Схемы валидации приложения: единственный источник контракта — src/lib/validation.ts. */
const schemas: Record<string, Json> = {
  ApiError: {
    type: "object",
    required: ["error"],
    description: "Формат ошибки API (SPEC 6.3)",
    properties: {
      error: {
        type: "object",
        required: ["code", "message"],
        properties: {
          code: { type: "string", enum: Object.keys(ERROR_STATUS) },
          message: { type: "string", description: "Человекочитаемое сообщение" },
          fields: {
            type: "object",
            additionalProperties: { type: "string" },
            description: "Ошибки полей формы",
          },
        },
      },
    },
  },
  CreateIssue: jsonSchema(createIssueSchema),
  UpdateIssue: jsonSchema(updateIssueSchema),
  IssueFilter: jsonSchema(issueFilterSchema),
  CreateProject: jsonSchema(createProjectSchema),
  UpdateProject: jsonSchema(updateProjectSchema),
  CreateLabel: jsonSchema(createLabelSchema),
  UpdateLabel: jsonSchema(updateLabelSchema),
  QuickAdd: jsonSchema(quickAddSchema),
  Comment: jsonSchema(commentSchema),
  Link: jsonSchema(linkSchema),
  CreateSprint: jsonSchema(createSprintSchema),
  UpdateSprint: jsonSchema(updateSprintSchema),
  CloseSprint: jsonSchema(closeSprintSchema),
  TimerAction: jsonSchema(timerActionSchema),
  // Тела специальных режимов, которых нет в Zod-контракте REST:
  // разбираются в route handlers, поэтому описаны здесь явно.
  QuickAddIssueBody: {
    type: "object",
    required: ["quickAdd"],
    description: "Быстрое добавление одной строкой (SPEC 7.1.8), парсится в quickAddIssue",
    properties: {
      quickAdd: {
        type: "string",
        minLength: 1,
        description: "Строка с токенами: !приоритет, #метка, @проект, +3д, ^имя",
      },
      projectId: { type: "string", description: "Проект по умолчанию" },
      status: { type: "string", enum: ["BACKLOG", "TODO"] },
    },
  },
  BulkUpdateBody: {
    type: "object",
    required: ["keys"],
    description: "Массовое обновление задач одним PATCH",
    properties: {
      keys: { type: "array", minItems: 1, items: { type: "string" } },
      patch: { $ref: "#/components/schemas/UpdateIssue" },
    },
  },
  ArchiveBody: {
    type: "object",
    required: ["archived"],
    description: "Архивирование проекта отдельным флагом",
    properties: { archived: { type: "boolean" } },
  },
  SprintActionBody: {
    type: "object",
    required: ["action"],
    description:
      "Управление жизненным циклом спринта: start фиксирует состав, close требует decision по незакрытым задачам, reopen возвращает спринт в работу",
    properties: {
      action: { type: "string", enum: ["start", "close", "reopen"] },
      decision: {
        type: "string",
        enum: [...CLOSE_DECISIONS],
        description: "Что сделать с незакрытыми задачами при `close` (обязателен, если есть незакрытые)",
      },
    },
  },
  ImportBody: {
    type: "object",
    required: ["file", "project"],
    description:
      "multipart/form-data: `file` — файл `.md`, `.csv` или `.json` (до 5 МБ, не более 500 задач), `project` — проект назначения",
    properties: {
      file: { type: "string", format: "binary", description: "Файл импорта" },
      project: { type: "string", description: "Ключ проекта, куда создаются задачи" },
      mode: {
        type: "string",
        enum: ["skip", "duplicate"],
        default: "skip",
        description: "`skip` — пропустить существующие по ключу, `duplicate` — создать дубликаты",
      },
      dryRun: {
        type: "string",
        enum: ["1"],
        description: "Предпросмотр: counts, первые 10 строк и ошибки разбора — без записи в базу",
      },
    },
  },
};

// ---------------------------------------------------------------- параметры

const PARAM_NOTES: Record<string, string> = {
  projectId: "Ключ проекта",
  status: "Статусы задач",
  priority: "Приоритеты",
  type: "Типы задач",
  label: "Названия меток",
  labelMode: "Совпадение меток",
  search: "Подстрока поиска",
  due: "Фильтр срока",
  sort: "Поле сортировки",
};

/** Соответствие query-параметров GET /issues полям схемы IssueFilter. */
const FILTER_SOURCES: Record<string, string> = {
  projectId: "projectId",
  status: "statuses",
  priority: "priorities",
  type: "types",
  label: "labels",
  labelMode: "labelMode",
  search: "search",
  due: "due",
  sort: "sort",
};

const LIST_PARAMS = new Set(["status", "priority", "type", "label"]);

/** Параметры GET /issues: значения и допустимые enum берутся из IssueFilter. */
function issueQueryParams(): Param[] {
  const filterProps = props(schemas.IssueFilter);
  const params: Param[] = Object.entries(FILTER_SOURCES).map(([name, source]) => {
    const prop = asJson(filterProps[source]);
    const sourceSchema = prop.type === "array" ? asJson(prop.items) : prop;
    const allowed = enumValues(sourceSchema).filter((value) => value !== "");
    const parts = [PARAM_NOTES[name]];
    if (LIST_PARAMS.has(name)) parts.push("значения через запятую");
    if (allowed.length) parts.push(`допустимо: ${allowed.map((v) => `\`${v}\``).join(", ")}`);
    return {
      name,
      in: "query",
      required: false,
      description: parts.filter(Boolean).join("; "),
      schema: { type: "string" },
    };
  });
  params.push(
    {
      name: "limit",
      in: "query",
      required: false,
      description: "Сколько задач вернуть (по умолчанию 50)",
      schema: { type: "integer", default: 50 },
    },
    {
      name: "cursor",
      in: "query",
      required: false,
      description: "Курсор предыдущей страницы (nextCursor)",
      schema: { type: "string" },
    },
  );
  return params;
}

const promptParams: Param[] = ["context", "checklist", "links"].map((name) => ({
  name,
  in: "query",
  required: false,
  description: `\`false\` — не включать ${name === "context" ? "контекст проекта" : name === "checklist" ? "чек-лист" : "связи"}`,
  schema: { type: "string", enum: ["true", "false"] },
}));
promptParams.push({
  name: "download",
  in: "query",
  required: false,
  description: "`1` — отдать файлом (Content-Disposition)",
  schema: { type: "string", enum: ["1"] },
});

// ---------------------------------------------------------------- эндпоинты

const ENDPOINTS: Endpoint[] = [
  {
    method: "GET",
    path: "/healthz",
    tag: "Служебное",
    auth: false,
    summary: "Проверка сервиса и соединения с БД",
    response: "{ status, service, apiVersion, stage, time } — без обёртки data",
    successSchema: {
      type: "object",
      properties: {
        status: { type: "string" },
        service: { type: "string" },
        apiVersion: { type: "string" },
        stage: { type: "string" },
        time: { type: "string", format: "date-time" },
      },
    },
    extraResponses: {
      "503": {
        description: "База данных недоступна",
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: { status: { type: "string" }, service: { type: "string" }, message: { type: "string" } },
            },
          },
        },
      },
    },
  },
  {
    method: "GET",
    path: "/issues",
    tag: "Задачи",
    summary: "Список задач: фильтры, сортировка, курсорная пагинация",
    response: "{ issues, total, hasMore, nextCursor }",
    params: issueQueryParams(),
  },
  {
    method: "POST",
    path: "/issues",
    tag: "Задачи",
    status: 201,
    summary: "Создать задачу или добавить одной строкой { quickAdd }",
    response: "{ issue }",
    body: ["CreateIssue", "QuickAddIssueBody"],
  },
  {
    method: "GET",
    path: "/issues/{key}",
    tag: "Задачи",
    summary: "Задача по ключу, например ACM-12",
    response: "{ issue }; 404 для неизвестного ключа",
  },
  {
    method: "PATCH",
    path: "/issues/{key}",
    tag: "Задачи",
    summary: "Изменить задачу; массово — { keys, patch }",
    response: "{ issue } или результат массового обновления",
    body: ["UpdateIssue", "BulkUpdateBody"],
  },
  {
    method: "DELETE",
    path: "/issues/{key}",
    tag: "Задачи",
    summary: "Удалить задачу",
    response: "{ key, deleted: true }",
  },
  {
    method: "GET",
    path: "/issues/{key}/prompt.md",
    tag: "Промпт",
    summary: "Промпт задачи в Markdown (SPEC 7.1.9)",
    response: "текст промпта, без обёртки data",
    contentType: "text/markdown",
    successSchema: { type: "string", description: "Markdown-текст промпта" },
    params: promptParams,
  },
  {
    method: "GET",
    path: "/issues/{key}/comments",
    tag: "Комментарии",
    summary: "Комментарии задачи",
    response: "{ comments }",
  },
  {
    method: "POST",
    path: "/issues/{key}/comments",
    tag: "Комментарии",
    status: 201,
    summary: "Добавить комментарий",
    response: "{ comment }",
    body: "Comment",
  },
  {
    method: "GET",
    path: "/issues/{key}/activity",
    tag: "История",
    summary: "История изменений задачи",
    response: "{ activity }",
  },
  {
    method: "GET",
    path: "/issues/{key}/links",
    tag: "Связи",
    summary: "Связи задачи с другими задачами",
    response: "массив связей",
  },
  {
    method: "POST",
    path: "/issues/{key}/links",
    tag: "Связи",
    status: 201,
    summary: "Связать задачу с другой (BLOCKS, BLOCKED_BY, RELATES_TO, DUPLICATES)",
    response: "{ link }",
    body: "Link",
  },
  {
    method: "DELETE",
    path: "/links/{id}",
    tag: "Связи",
    summary: "Удалить связь",
    response: "{ id, deleted: true }",
  },
  {
    method: "GET",
    path: "/sprints",
    tag: "Спринты",
    summary: "Спринты проекта: активный, запланированные, завершённые",
    response: "{ sprints }",
    params: [
      {
        name: "project",
        in: "query",
        required: true,
        description: "Ключ проекта",
        schema: { type: "string" },
      },
    ],
  },
  {
    method: "POST",
    path: "/sprints",
    tag: "Спринты",
    status: 201,
    summary: "Создать спринт (один активный на проект)",
    response: "{ sprint }",
    body: "CreateSprint",
  },
  {
    method: "GET",
    path: "/sprints/{id}",
    tag: "Спринты",
    summary: "Спринт по идентификатору, со статистикой и составом",
    response: "{ sprint }",
  },
  {
    method: "PATCH",
    path: "/sprints/{id}",
    tag: "Спринты",
    summary: "Изменить спринт (название, цель, даты)",
    response: "{ sprint }",
    body: "UpdateSprint",
  },
  {
    method: "DELETE",
    path: "/sprints/{id}",
    tag: "Спринты",
    summary: "Удалить спринт (только незапущенный)",
    response: "{ deleted: true }",
  },
  {
    method: "POST",
    path: "/sprints/{id}/close",
    tag: "Спринты",
    summary: "Жизненный цикл спринта: start фиксирует состав, close закрывает, reopen переоткрывает",
    response: "{ sprint }",
    body: "SprintActionBody",
  },
  {
    method: "GET",
    path: "/issues/{key}/timer",
    tag: "Время",
    summary: "Активный таймер пользователя (один на пользователя)",
    response: "{ timer } — null, если таймер не запущен",
  },
  {
    method: "POST",
    path: "/issues/{key}/timer",
    tag: "Время",
    summary: "Запустить таймер на задаче или остановить текущий (stop — без привязки к задаче)",
    response: "{ timer } при `start`, `{ entry }` при `stop`",
    body: "TimerAction",
  },
  {
    method: "GET",
    path: "/reports/summary",
    tag: "Отчёты",
    summary: "Сводка отчёта за период: статусы, типы, метки, время vs оценки, затяжные и «застрявшие»",
    response: "{ report }",
    params: [
      {
        name: "project",
        in: "query",
        required: false,
        description: "Ключ проекта; без него — по всем проектам",
        schema: { type: "string" },
      },
      {
        name: "from",
        in: "query",
        required: false,
        description: "Начало периода, `YYYY-MM-DD` (по умолчанию — месяц назад)",
        schema: { type: "string", format: "date" },
      },
      {
        name: "to",
        in: "query",
        required: false,
        description: "Конец периода, `YYYY-MM-DD` (по умолчанию — сегодня)",
        schema: { type: "string", format: "date" },
      },
      {
        name: "stuckDays",
        in: "query",
        required: false,
        description: "Порог «застрявших» задач в статусе «В работе», дней (по умолчанию 3)",
        schema: { type: "integer", default: 3 },
      },
      {
        name: "format",
        in: "query",
        required: false,
        description: "`md` — отдать отчётом файлом в Markdown (SPEC 7.3.3), вместо JSON",
        schema: { type: "string", enum: ["md"] },
      },
    ],
  },
  {
    method: "GET",
    path: "/labels",
    tag: "Метки",
    summary: "Список меток",
    response: "{ labels }",
  },
  {
    method: "POST",
    path: "/labels",
    tag: "Метки",
    status: 201,
    summary: "Создать метку",
    response: "{ label }",
    body: "CreateLabel",
  },
  {
    method: "GET",
    path: "/projects",
    tag: "Проекты",
    summary: "Список проектов",
    response: "{ projects }",
    params: [
      {
        name: "includeArchived",
        in: "query",
        required: false,
        description: "`true` — включить архивные проекты",
        schema: { type: "string", enum: ["true"] },
      },
    ],
  },
  {
    method: "POST",
    path: "/projects",
    tag: "Проекты",
    status: 201,
    summary: "Создать проект",
    response: "{ project }",
    body: "CreateProject",
  },
  {
    method: "GET",
    path: "/projects/{key}",
    tag: "Проекты",
    summary: "Проект по ключу",
    response: "{ project }",
  },
  {
    method: "PATCH",
    path: "/projects/{key}",
    tag: "Проекты",
    summary: "Изменить проект; архивирование — { archived }",
    response: "{ project }",
    body: ["UpdateProject", "ArchiveBody"],
  },
  {
    method: "DELETE",
    path: "/projects/{key}",
    tag: "Проекты",
    summary: "Удалить проект (нужен confirm с ключом проекта)",
    response: "{ key, deleted: true }",
    params: [
      {
        name: "confirm",
        in: "query",
        required: true,
        description: "Ключ проекта как подтверждение удаления",
        schema: { type: "string" },
      },
    ],
  },
  {
    method: "GET",
    path: "/search",
    tag: "Задачи",
    summary: "Быстрый поиск по задачам",
    response: "{ query, issues }",
    params: [
      {
        name: "q",
        in: "query",
        required: false,
        description: "Поисковый запрос",
        schema: { type: "string" },
      },
      {
        name: "limit",
        in: "query",
        required: false,
        description: "Максимум результатов (по умолчанию 20, не больше 100)",
        schema: { type: "integer", default: 20, maximum: 100 },
      },
    ],
  },
  {
    method: "GET",
    path: "/export",
    tag: "Импорт/экспорт",
    summary:
      "Файл выгрузки (SPEC 6.6): проект в любом формате, все данные инсталляции — только JSON, одна задача — по `issue`",
    response: "Файл с заголовками Content-Type и Content-Disposition: attachment",
    params: [
      {
        name: "format",
        in: "query",
        required: true,
        description: "Формат файла",
        schema: { type: "string", enum: ["json", "md", "csv"] },
      },
      {
        name: "project",
        in: "query",
        required: false,
        description: "Ключ проекта; без него — все данные (только формат json, бэкап SPEC 7.1.10)",
        schema: { type: "string" },
      },
      {
        name: "issue",
        in: "query",
        required: false,
        description: "Ключ задачи — выгрузить одну задачу (SPEC 7.2.5)",
        schema: { type: "string" },
      },
    ],
  },
  {
    method: "POST",
    path: "/import",
    tag: "Импорт/экспорт",
    status: 201,
    summary:
      "Импорт .md/.csv/.json (SPEC 6.6): сначала предпросмотр через dryRun, затем создание одной транзакцией",
    response:
      "{ parsed, created, skipped, errors: [{ line, message }], preview: первые 10 строк разбора }",
    body: "ImportBody",
  },
];

// ---------------------------------------------------------------- сборка OpenAPI

function ref(name: string): Json {
  return { $ref: `#/components/schemas/${name}` };
}

function responseRef(name: string): Json {
  return { $ref: `#/components/responses/${name}` };
}

function dataSchema(shape: string): Json {
  return {
    type: "object",
    required: ["data"],
    properties: {
      data: { type: "object", description: shape.replaceAll("`", "") },
    },
  };
}

function pathParams(template: string): Param[] {
  return [...template.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    name,
    in: "path" as const,
    required: true,
    description:
      name === "key"
        ? "Ключ задачи или проекта, например ACM-12"
        : name === "id"
          ? "Идентификатор связи или спринта"
          : "Идентификатор ресурса",
    schema: { type: "string" },
  }));
}

function buildResponses(endpoint: Endpoint): Json {
  const out: Json = {
    [String(endpoint.status ?? 200)]: {
      description: endpoint.response.replaceAll("`", ""),
      content: {
        [endpoint.contentType ?? "application/json"]: {
          schema: endpoint.successSchema ?? dataSchema(endpoint.response),
        },
      },
    },
  };
  if (endpoint.auth !== false) out["401"] = responseRef("Unauthorized");
  if (endpoint.body || endpoint.params?.some((param) => param.in === "query")) {
    out["400"] = responseRef("ValidationFailed");
  }
  if (endpoint.path.includes("{")) out["404"] = responseRef("NotFound");
  Object.assign(out, endpoint.extraResponses ?? {});
  return out;
}

const paths: Record<string, Json> = {};
for (const endpoint of ENDPOINTS) {
  const operation: Json = {
    summary: endpoint.summary,
    tags: [endpoint.tag],
    security: endpoint.auth === false ? [] : [{ sessionCookie: [] }],
    responses: buildResponses(endpoint),
  };

  const parameters = [...pathParams(endpoint.path), ...(endpoint.params ?? [])];
  if (parameters.length > 0) {
    operation.parameters = parameters.map((param) => ({ ...param }));
  }

  if (endpoint.body) {
    const names = typeof endpoint.body === "string" ? [endpoint.body] : endpoint.body;
    operation.requestBody = {
      required: endpoint.method !== "PATCH",
      content: {
        "application/json": { schema: names.length === 1 ? ref(names[0]) : { oneOf: names.map(ref) } },
      },
    };
  }

  const item = (paths[endpoint.path] ??= {});
  item[endpoint.method.toLowerCase()] = operation;
}

const openapi: Json = {
  openapi: "3.1.0",
  info: {
    title: "TaskTreker API",
    version: "0.1.0",
    description:
      "Трекер задач для вайбкодера-фрилансера: задача = готовый промпт для ИИ-агента. " +
      "Схема сгенерирована из Zod-контракта (npm run docs:api).",
  },
  servers: [{ url: "http://localhost:3000/api/v1", description: "Локальная разработка" }],
  tags: [...new Set(ENDPOINTS.map((endpoint) => endpoint.tag))].map((name) => ({ name })),
  security: [{ sessionCookie: [] }],
  components: {
    securitySchemes: {
      sessionCookie: { type: "apiKey", in: "cookie", name: SESSION_COOKIE },
    },
    schemas,
    responses: {
      Unauthorized: {
        description: "Нет действующей сессии (UNAUTHORIZED)",
        content: { "application/json": { schema: ref("ApiError") } },
      },
      ValidationFailed: {
        description: "Ошибка валидации (VALIDATION_FAILED), детали — в error.fields",
        content: { "application/json": { schema: ref("ApiError") } },
      },
      NotFound: {
        description: "Не найдено (NOT_FOUND)",
        content: { "application/json": { schema: ref("ApiError") } },
      },
    },
  },
  paths,
};

// ---------------------------------------------------------------- markdown

const lines: string[] = [
  "# TaskTreker API",
  "",
  "> Файл сгенерирован из Zod-схем командой `npm run docs:api` (SPEC 12).",
  "> Ручные правки будут перезаписаны: меняйте src/lib/validation.ts и перегенерируйте.",
  "",
  "- Базовый путь: `/api/v1`.",
  `- Аутентификация: сессионная cookie \`${SESSION_COOKIE}\`; без неё — \`401 UNAUTHORIZED\` (кроме \`GET /healthz\`).`,
  "- Успешные ответы обёрнуты в `{ \"data\": ... }`; исключения — `GET /healthz`, `GET /issues/{key}/prompt.md`, `GET /reports/summary?format=md` и `GET /export` (отдают файл, а не JSON).",
  "- Тела запросов валидируются схемами из `src/lib/validation.ts`; они же лежат в `components.schemas`.",
  "",
  "## Формат ошибок (SPEC 6.3)",
  "",
  "```json",
  JSON.stringify(
    {
      error: {
        code: "VALIDATION_FAILED",
        message: "Некорректные данные",
        fields: { title: "Название обязательно" },
      },
    },
    null,
    2,
  ),
  "```",
  "",
  "| code | HTTP |",
  "|---|---:|",
  ...Object.entries(ERROR_STATUS).map(([code, status]) => `| \`${code}\` | ${status} |`),
  "",
  "## Эндпоинты",
  "",
  "| Метод | Путь | Описание | Авторизация | Ответ |",
  "|---|---|---|---|---|",
  ...ENDPOINTS.map(
    (endpoint) =>
      `| ${endpoint.method} | \`${endpoint.path}\` | ${endpoint.summary} | ${
        endpoint.auth === false ? "нет" : "cookie"
      } | \`${endpoint.response.replaceAll("|", "\\|")}\` |`,
  ),
  "",
  "## OpenAPI 3.1",
  "",
  "Полная схема: пути, параметры, тела запросов и `components.schemas` (последние сгенерированы из Zod).",
  "",
  "```json",
  JSON.stringify(openapi, null, 2),
  "```",
  "",
];

const target = path.resolve(process.cwd(), "docs/API.md");
writeFileSync(target, `${lines.join("\n")}`, "utf8");
console.log(
  `[docs:api] ${path.relative(process.cwd(), target)} обновлён: ` +
    `${ENDPOINTS.length} операций, ${Object.keys(schemas).length} схем`,
);
