# TaskTreker API

> Файл сгенерирован из Zod-схем командой `npm run docs:api` (SPEC 12).
> Ручные правки будут перезаписаны: меняйте src/lib/validation.ts и перегенерируйте.

- Базовый путь: `/api/v1`.
- Аутентификация: сессионная cookie `tt_session`; без неё — `401 UNAUTHORIZED` (кроме `GET /healthz`).
- Успешные ответы обёрнуты в `{ "data": ... }`; исключения — `GET /healthz`, `GET /issues/{key}/prompt.md`, `GET /reports/summary?format=md` и `GET /export` (отдают файл, а не JSON).
- Тела запросов валидируются схемами из `src/lib/validation.ts`; они же лежат в `components.schemas`.

## Формат ошибок (SPEC 6.3)

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Некорректные данные",
    "fields": {
      "title": "Название обязательно"
    }
  }
}
```

| code | HTTP |
|---|---:|
| `VALIDATION_FAILED` | 400 |
| `UNAUTHORIZED` | 401 |
| `FORBIDDEN` | 403 |
| `NOT_FOUND` | 404 |
| `CONFLICT` | 409 |
| `INVALID_TRANSITION` | 422 |
| `PROJECT_ARCHIVED` | 422 |
| `RATE_LIMITED` | 429 |
| `INTERNAL` | 500 |

## Эндпоинты

| Метод | Путь | Описание | Авторизация | Ответ |
|---|---|---|---|---|
| GET | `/healthz` | Проверка сервиса и соединения с БД | нет | `{ status, service, apiVersion, stage, time } — без обёртки data` |
| GET | `/issues` | Список задач: фильтры, сортировка, курсорная пагинация | cookie | `{ issues, total, hasMore, nextCursor }` |
| POST | `/issues` | Создать задачу или добавить одной строкой { quickAdd } | cookie | `{ issue }` |
| GET | `/issues/{key}` | Задача по ключу, например ACM-12 | cookie | `{ issue }; 404 для неизвестного ключа` |
| PATCH | `/issues/{key}` | Изменить задачу; массово — { keys, patch } | cookie | `{ issue } или результат массового обновления` |
| DELETE | `/issues/{key}` | Удалить задачу | cookie | `{ key, deleted: true }` |
| GET | `/issues/{key}/prompt.md` | Промпт задачи в Markdown (SPEC 7.1.9) | cookie | `текст промпта, без обёртки data` |
| GET | `/issues/{key}/comments` | Комментарии задачи | cookie | `{ comments }` |
| POST | `/issues/{key}/comments` | Добавить комментарий | cookie | `{ comment }` |
| GET | `/issues/{key}/activity` | История изменений задачи | cookie | `{ activity }` |
| GET | `/issues/{key}/links` | Связи задачи с другими задачами | cookie | `массив связей` |
| POST | `/issues/{key}/links` | Связать задачу с другой (BLOCKS, BLOCKED_BY, RELATES_TO, DUPLICATES) | cookie | `{ link }` |
| DELETE | `/links/{id}` | Удалить связь | cookie | `{ id, deleted: true }` |
| GET | `/sprints` | Спринты проекта: активный, запланированные, завершённые | cookie | `{ sprints }` |
| POST | `/sprints` | Создать спринт (один активный на проект) | cookie | `{ sprint }` |
| GET | `/sprints/{id}` | Спринт по идентификатору, со статистикой и составом | cookie | `{ sprint }` |
| PATCH | `/sprints/{id}` | Изменить спринт (название, цель, даты) | cookie | `{ sprint }` |
| DELETE | `/sprints/{id}` | Удалить спринт (только незапущенный) | cookie | `{ deleted: true }` |
| POST | `/sprints/{id}/close` | Жизненный цикл спринта: start фиксирует состав, close закрывает, reopen переоткрывает | cookie | `{ sprint }` |
| GET | `/issues/{key}/timer` | Активный таймер пользователя (один на пользователя) | cookie | `{ timer } — null, если таймер не запущен` |
| POST | `/issues/{key}/timer` | Запустить таймер на задаче или остановить текущий (stop — без привязки к задаче) | cookie | `{ timer } при `start`, `{ entry }` при `stop`` |
| GET | `/reports/summary` | Сводка отчёта за период: статусы, типы, метки, время vs оценки, затяжные и «застрявшие» | cookie | `{ report }` |
| GET | `/labels` | Список меток | cookie | `{ labels }` |
| POST | `/labels` | Создать метку | cookie | `{ label }` |
| GET | `/projects` | Список проектов | cookie | `{ projects }` |
| POST | `/projects` | Создать проект | cookie | `{ project }` |
| GET | `/projects/{key}` | Проект по ключу | cookie | `{ project }` |
| PATCH | `/projects/{key}` | Изменить проект; архивирование — { archived } | cookie | `{ project }` |
| DELETE | `/projects/{key}` | Удалить проект (нужен confirm с ключом проекта) | cookie | `{ key, deleted: true }` |
| GET | `/search` | Быстрый поиск по задачам | cookie | `{ query, issues }` |
| GET | `/export` | Файл выгрузки (SPEC 6.6): проект в любом формате, все данные инсталляции — только JSON, одна задача — по `issue` | cookie | `Файл с заголовками Content-Type и Content-Disposition: attachment` |
| POST | `/import` | Импорт .md/.csv/.json (SPEC 6.6): сначала предпросмотр через dryRun, затем создание одной транзакцией | cookie | `{ parsed, created, skipped, errors: [{ line, message }], preview: первые 10 строк разбора }` |

## OpenAPI 3.1

Полная схема: пути, параметры, тела запросов и `components.schemas` (последние сгенерированы из Zod).

```json
{
  "openapi": "3.1.0",
  "info": {
    "title": "TaskTreker API",
    "version": "0.1.0",
    "description": "Трекер задач для вайбкодера-фрилансера: задача = готовый промпт для ИИ-агента. Схема сгенерирована из Zod-контракта (npm run docs:api)."
  },
  "servers": [
    {
      "url": "http://localhost:3000/api/v1",
      "description": "Локальная разработка"
    }
  ],
  "tags": [
    {
      "name": "Служебное"
    },
    {
      "name": "Задачи"
    },
    {
      "name": "Промпт"
    },
    {
      "name": "Комментарии"
    },
    {
      "name": "История"
    },
    {
      "name": "Связи"
    },
    {
      "name": "Спринты"
    },
    {
      "name": "Время"
    },
    {
      "name": "Отчёты"
    },
    {
      "name": "Метки"
    },
    {
      "name": "Проекты"
    },
    {
      "name": "Импорт/экспорт"
    }
  ],
  "security": [
    {
      "sessionCookie": []
    }
  ],
  "components": {
    "securitySchemes": {
      "sessionCookie": {
        "type": "apiKey",
        "in": "cookie",
        "name": "tt_session"
      }
    },
    "schemas": {
      "ApiError": {
        "type": "object",
        "required": [
          "error"
        ],
        "description": "Формат ошибки API (SPEC 6.3)",
        "properties": {
          "error": {
            "type": "object",
            "required": [
              "code",
              "message"
            ],
            "properties": {
              "code": {
                "type": "string",
                "enum": [
                  "VALIDATION_FAILED",
                  "UNAUTHORIZED",
                  "FORBIDDEN",
                  "NOT_FOUND",
                  "CONFLICT",
                  "INVALID_TRANSITION",
                  "PROJECT_ARCHIVED",
                  "RATE_LIMITED",
                  "INTERNAL"
                ]
              },
              "message": {
                "type": "string",
                "description": "Человекочитаемое сообщение"
              },
              "fields": {
                "type": "object",
                "additionalProperties": {
                  "type": "string"
                },
                "description": "Ошибки полей формы"
              }
            }
          }
        }
      },
      "CreateIssue": {
        "type": "object",
        "properties": {
          "title": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "description": {
            "anyOf": [
              {
                "type": "string",
                "maxLength": 5000
              },
              {
                "type": "null"
              }
            ]
          },
          "type": {
            "type": "string",
            "enum": [
              "TASK",
              "FEATURE",
              "BUG",
              "CHORE"
            ]
          },
          "status": {
            "type": "string",
            "enum": [
              "BACKLOG",
              "TODO",
              "IN_PROGRESS",
              "IN_REVIEW",
              "DONE",
              "CANCELED"
            ]
          },
          "priority": {
            "type": "string",
            "enum": [
              "URGENT",
              "HIGH",
              "MEDIUM",
              "LOW",
              "LOWEST"
            ]
          },
          "labels": {
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            },
            "maxItems": 20
          },
          "estimateMin": {
            "anyOf": [
              {
                "type": "integer",
                "minimum": 0,
                "maximum": 60000
              },
              {
                "type": "null"
              }
            ]
          },
          "dueDate": {
            "anyOf": [
              {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "string",
                    "format": "date-time"
                  }
                ]
              },
              {
                "type": "null"
              }
            ]
          },
          "checklist": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "text": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 500
                },
                "done": {
                  "type": "boolean",
                  "default": false
                },
                "position": {
                  "type": "integer",
                  "minimum": 0
                }
              },
              "required": [
                "text"
              ],
              "additionalProperties": false
            },
            "maxItems": 200
          },
          "projectId": {
            "type": "string",
            "minLength": 1
          }
        },
        "required": [
          "title",
          "projectId"
        ],
        "additionalProperties": false
      },
      "UpdateIssue": {
        "type": "object",
        "properties": {
          "title": {
            "type": "string",
            "minLength": 1,
            "maxLength": 200
          },
          "description": {
            "anyOf": [
              {
                "type": "string",
                "maxLength": 5000
              },
              {
                "type": "null"
              }
            ]
          },
          "type": {
            "type": "string",
            "enum": [
              "TASK",
              "FEATURE",
              "BUG",
              "CHORE"
            ]
          },
          "status": {
            "type": "string",
            "enum": [
              "BACKLOG",
              "TODO",
              "IN_PROGRESS",
              "IN_REVIEW",
              "DONE",
              "CANCELED"
            ]
          },
          "priority": {
            "type": "string",
            "enum": [
              "URGENT",
              "HIGH",
              "MEDIUM",
              "LOW",
              "LOWEST"
            ]
          },
          "labels": {
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            },
            "maxItems": 20
          },
          "estimateMin": {
            "anyOf": [
              {
                "type": "integer",
                "minimum": 0,
                "maximum": 60000
              },
              {
                "type": "null"
              }
            ]
          },
          "dueDate": {
            "anyOf": [
              {
                "anyOf": [
                  {
                    "type": "string"
                  },
                  {
                    "type": "string",
                    "format": "date-time"
                  }
                ]
              },
              {
                "type": "null"
              }
            ]
          },
          "checklist": {
            "type": "array",
            "items": {
              "type": "object",
              "properties": {
                "text": {
                  "type": "string",
                  "minLength": 1,
                  "maxLength": 500
                },
                "done": {
                  "type": "boolean",
                  "default": false
                },
                "position": {
                  "type": "integer",
                  "minimum": 0
                }
              },
              "required": [
                "text"
              ],
              "additionalProperties": false
            },
            "maxItems": 200
          }
        },
        "additionalProperties": false
      },
      "IssueFilter": {
        "type": "object",
        "properties": {
          "projectId": {
            "type": "string",
            "minLength": 1
          },
          "statuses": {
            "type": "array",
            "items": {
              "type": "string",
              "enum": [
                "BACKLOG",
                "TODO",
                "IN_PROGRESS",
                "IN_REVIEW",
                "DONE",
                "CANCELED"
              ]
            }
          },
          "priorities": {
            "type": "array",
            "items": {
              "type": "string",
              "enum": [
                "URGENT",
                "HIGH",
                "MEDIUM",
                "LOW",
                "LOWEST"
              ]
            }
          },
          "types": {
            "type": "array",
            "items": {
              "type": "string",
              "enum": [
                "TASK",
                "FEATURE",
                "BUG",
                "CHORE"
              ]
            }
          },
          "labels": {
            "type": "array",
            "items": {
              "type": "string",
              "minLength": 1
            }
          },
          "labelMode": {
            "type": "string",
            "enum": [
              "any",
              "all"
            ]
          },
          "search": {
            "type": "string"
          },
          "due": {
            "type": "string",
            "enum": [
              "",
              "overdue",
              "today",
              "week",
              "none"
            ]
          },
          "sort": {
            "type": "string",
            "enum": [
              "manual",
              "priority",
              "dueDate",
              "updatedAt",
              "createdAt",
              "key"
            ]
          },
          "limit": {
            "type": "integer",
            "minimum": 1,
            "maximum": 1000,
            "default": 50
          },
          "cursor": {
            "type": "string",
            "minLength": 1
          }
        },
        "additionalProperties": false
      },
      "CreateProject": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          },
          "key": {
            "type": "string",
            "minLength": 2,
            "maxLength": 8,
            "pattern": "^[A-Z][A-Z0-9]*$"
          },
          "description": {
            "anyOf": [
              {
                "type": "string",
                "maxLength": 500
              },
              {
                "type": "null"
              }
            ]
          },
          "color": {
            "type": "string",
            "pattern": "^#[0-9A-Fa-f]{6}$",
            "default": "#6366f1"
          },
          "repoUrl": {
            "anyOf": [
              {
                "type": "string",
                "maxLength": 300
              },
              {
                "type": "null"
              }
            ]
          },
          "stackNotes": {
            "anyOf": [
              {
                "type": "string",
                "maxLength": 2000
              },
              {
                "type": "null"
              }
            ]
          },
          "wipLimit": {
            "anyOf": [
              {
                "type": "integer",
                "minimum": 1,
                "maximum": 999
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "required": [
          "name",
          "key"
        ],
        "additionalProperties": false
      },
      "UpdateProject": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          },
          "key": {
            "type": "string",
            "minLength": 2,
            "maxLength": 8,
            "pattern": "^[A-Z][A-Z0-9]*$"
          },
          "description": {
            "anyOf": [
              {
                "type": "string",
                "maxLength": 500
              },
              {
                "type": "null"
              }
            ]
          },
          "color": {
            "type": "string",
            "pattern": "^#[0-9A-Fa-f]{6}$"
          },
          "repoUrl": {
            "anyOf": [
              {
                "type": "string",
                "maxLength": 300
              },
              {
                "type": "null"
              }
            ]
          },
          "stackNotes": {
            "anyOf": [
              {
                "type": "string",
                "maxLength": 2000
              },
              {
                "type": "null"
              }
            ]
          },
          "wipLimit": {
            "anyOf": [
              {
                "type": "integer",
                "minimum": 1,
                "maximum": 999
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "additionalProperties": false
      },
      "CreateLabel": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "minLength": 1,
            "maxLength": 50
          },
          "color": {
            "type": "string",
            "pattern": "^#[0-9A-Fa-f]{6}$"
          }
        },
        "required": [
          "name"
        ],
        "additionalProperties": false
      },
      "UpdateLabel": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "minLength": 1,
            "maxLength": 50
          },
          "color": {
            "type": "string",
            "pattern": "^#[0-9A-Fa-f]{6}$"
          }
        },
        "additionalProperties": false
      },
      "QuickAdd": {
        "type": "object",
        "properties": {
          "input": {
            "type": "string",
            "minLength": 1
          },
          "projectId": {
            "type": "string",
            "minLength": 1
          },
          "status": {
            "type": "string",
            "enum": [
              "BACKLOG",
              "TODO"
            ]
          }
        },
        "required": [
          "input"
        ],
        "additionalProperties": false
      },
      "Comment": {
        "type": "object",
        "properties": {
          "body": {
            "type": "string",
            "minLength": 1,
            "maxLength": 5000
          }
        },
        "required": [
          "body"
        ],
        "additionalProperties": false
      },
      "Link": {
        "type": "object",
        "properties": {
          "toKey": {
            "type": "string",
            "minLength": 1
          },
          "type": {
            "type": "string",
            "enum": [
              "BLOCKS",
              "BLOCKED_BY",
              "RELATES_TO",
              "DUPLICATES"
            ]
          }
        },
        "required": [
          "toKey",
          "type"
        ],
        "additionalProperties": false
      },
      "CreateSprint": {
        "type": "object",
        "properties": {
          "projectId": {
            "type": "string",
            "minLength": 1
          },
          "name": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          },
          "goal": {
            "anyOf": [
              {
                "type": "string",
                "maxLength": 500
              },
              {
                "type": "null"
              }
            ]
          },
          "startsAt": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "string",
                "format": "date-time"
              }
            ]
          },
          "endsAt": {
            "$ref": "#/properties/startsAt"
          }
        },
        "required": [
          "projectId",
          "name",
          "startsAt",
          "endsAt"
        ],
        "additionalProperties": false
      },
      "UpdateSprint": {
        "type": "object",
        "properties": {
          "name": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          },
          "goal": {
            "anyOf": [
              {
                "type": "string",
                "maxLength": 500
              },
              {
                "type": "null"
              }
            ]
          },
          "startsAt": {
            "anyOf": [
              {
                "type": "string"
              },
              {
                "type": "string",
                "format": "date-time"
              }
            ]
          },
          "endsAt": {
            "$ref": "#/properties/startsAt"
          }
        },
        "additionalProperties": false
      },
      "CloseSprint": {
        "type": "object",
        "properties": {
          "decision": {
            "anyOf": [
              {
                "type": "string",
                "enum": [
                  "NEXT_SPRINT",
                  "BACKLOG",
                  "KEEP"
                ]
              },
              {
                "type": "null"
              }
            ]
          }
        },
        "additionalProperties": false
      },
      "TimerAction": {
        "type": "object",
        "properties": {
          "action": {
            "type": "string",
            "enum": [
              "start",
              "stop"
            ]
          }
        },
        "required": [
          "action"
        ],
        "additionalProperties": false
      },
      "QuickAddIssueBody": {
        "type": "object",
        "required": [
          "quickAdd"
        ],
        "description": "Быстрое добавление одной строкой (SPEC 7.1.8), парсится в quickAddIssue",
        "properties": {
          "quickAdd": {
            "type": "string",
            "minLength": 1,
            "description": "Строка с токенами: !приоритет, #метка, @проект, +3д, ^имя"
          },
          "projectId": {
            "type": "string",
            "description": "Проект по умолчанию"
          },
          "status": {
            "type": "string",
            "enum": [
              "BACKLOG",
              "TODO"
            ]
          }
        }
      },
      "BulkUpdateBody": {
        "type": "object",
        "required": [
          "keys"
        ],
        "description": "Массовое обновление задач одним PATCH",
        "properties": {
          "keys": {
            "type": "array",
            "minItems": 1,
            "items": {
              "type": "string"
            }
          },
          "patch": {
            "$ref": "#/components/schemas/UpdateIssue"
          }
        }
      },
      "ArchiveBody": {
        "type": "object",
        "required": [
          "archived"
        ],
        "description": "Архивирование проекта отдельным флагом",
        "properties": {
          "archived": {
            "type": "boolean"
          }
        }
      },
      "SprintActionBody": {
        "type": "object",
        "required": [
          "action"
        ],
        "description": "Управление жизненным циклом спринта: start фиксирует состав, close требует decision по незакрытым задачам, reopen возвращает спринт в работу",
        "properties": {
          "action": {
            "type": "string",
            "enum": [
              "start",
              "close",
              "reopen"
            ]
          },
          "decision": {
            "type": "string",
            "enum": [
              "NEXT_SPRINT",
              "BACKLOG",
              "KEEP"
            ],
            "description": "Что сделать с незакрытыми задачами при `close` (обязателен, если есть незакрытые)"
          }
        }
      },
      "ImportBody": {
        "type": "object",
        "required": [
          "file",
          "project"
        ],
        "description": "multipart/form-data: `file` — файл `.md`, `.csv` или `.json` (до 5 МБ, не более 500 задач), `project` — проект назначения",
        "properties": {
          "file": {
            "type": "string",
            "format": "binary",
            "description": "Файл импорта"
          },
          "project": {
            "type": "string",
            "description": "Ключ проекта, куда создаются задачи"
          },
          "mode": {
            "type": "string",
            "enum": [
              "skip",
              "duplicate"
            ],
            "default": "skip",
            "description": "`skip` — пропустить существующие по ключу, `duplicate` — создать дубликаты"
          },
          "dryRun": {
            "type": "string",
            "enum": [
              "1"
            ],
            "description": "Предпросмотр: counts, первые 10 строк и ошибки разбора — без записи в базу"
          }
        }
      }
    },
    "responses": {
      "Unauthorized": {
        "description": "Нет действующей сессии (UNAUTHORIZED)",
        "content": {
          "application/json": {
            "schema": {
              "$ref": "#/components/schemas/ApiError"
            }
          }
        }
      },
      "ValidationFailed": {
        "description": "Ошибка валидации (VALIDATION_FAILED), детали — в error.fields",
        "content": {
          "application/json": {
            "schema": {
              "$ref": "#/components/schemas/ApiError"
            }
          }
        }
      },
      "NotFound": {
        "description": "Не найдено (NOT_FOUND)",
        "content": {
          "application/json": {
            "schema": {
              "$ref": "#/components/schemas/ApiError"
            }
          }
        }
      }
    }
  },
  "paths": {
    "/healthz": {
      "get": {
        "summary": "Проверка сервиса и соединения с БД",
        "tags": [
          "Служебное"
        ],
        "security": [],
        "responses": {
          "200": {
            "description": "{ status, service, apiVersion, stage, time } — без обёртки data",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "properties": {
                    "status": {
                      "type": "string"
                    },
                    "service": {
                      "type": "string"
                    },
                    "apiVersion": {
                      "type": "string"
                    },
                    "stage": {
                      "type": "string"
                    },
                    "time": {
                      "type": "string",
                      "format": "date-time"
                    }
                  }
                }
              }
            }
          },
          "503": {
            "description": "База данных недоступна",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "properties": {
                    "status": {
                      "type": "string"
                    },
                    "service": {
                      "type": "string"
                    },
                    "message": {
                      "type": "string"
                    }
                  }
                }
              }
            }
          }
        }
      }
    },
    "/issues": {
      "get": {
        "summary": "Список задач: фильтры, сортировка, курсорная пагинация",
        "tags": [
          "Задачи"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ issues, total, hasMore, nextCursor }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ issues, total, hasMore, nextCursor }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          }
        },
        "parameters": [
          {
            "name": "projectId",
            "in": "query",
            "required": false,
            "description": "Ключ проекта",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "status",
            "in": "query",
            "required": false,
            "description": "Статусы задач; значения через запятую; допустимо: `BACKLOG`, `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`, `CANCELED`",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "priority",
            "in": "query",
            "required": false,
            "description": "Приоритеты; значения через запятую; допустимо: `URGENT`, `HIGH`, `MEDIUM`, `LOW`, `LOWEST`",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "type",
            "in": "query",
            "required": false,
            "description": "Типы задач; значения через запятую; допустимо: `TASK`, `FEATURE`, `BUG`, `CHORE`",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "label",
            "in": "query",
            "required": false,
            "description": "Названия меток; значения через запятую",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "labelMode",
            "in": "query",
            "required": false,
            "description": "Совпадение меток; допустимо: `any`, `all`",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "search",
            "in": "query",
            "required": false,
            "description": "Подстрока поиска",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "due",
            "in": "query",
            "required": false,
            "description": "Фильтр срока; допустимо: `overdue`, `today`, `week`, `none`",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "sort",
            "in": "query",
            "required": false,
            "description": "Поле сортировки; допустимо: `manual`, `priority`, `dueDate`, `updatedAt`, `createdAt`, `key`",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "limit",
            "in": "query",
            "required": false,
            "description": "Сколько задач вернуть (по умолчанию 50)",
            "schema": {
              "type": "integer",
              "default": 50
            }
          },
          {
            "name": "cursor",
            "in": "query",
            "required": false,
            "description": "Курсор предыдущей страницы (nextCursor)",
            "schema": {
              "type": "string"
            }
          }
        ]
      },
      "post": {
        "summary": "Создать задачу или добавить одной строкой { quickAdd }",
        "tags": [
          "Задачи"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "201": {
            "description": "{ issue }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ issue }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          }
        },
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "oneOf": [
                  {
                    "$ref": "#/components/schemas/CreateIssue"
                  },
                  {
                    "$ref": "#/components/schemas/QuickAddIssueBody"
                  }
                ]
              }
            }
          }
        }
      }
    },
    "/issues/{key}": {
      "get": {
        "summary": "Задача по ключу, например ACM-12",
        "tags": [
          "Задачи"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ issue }; 404 для неизвестного ключа",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ issue }; 404 для неизвестного ключа"
                    }
                  }
                }
              }
            }
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          }
        ]
      },
      "patch": {
        "summary": "Изменить задачу; массово — { keys, patch }",
        "tags": [
          "Задачи"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ issue } или результат массового обновления",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ issue } или результат массового обновления"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          }
        ],
        "requestBody": {
          "required": false,
          "content": {
            "application/json": {
              "schema": {
                "oneOf": [
                  {
                    "$ref": "#/components/schemas/UpdateIssue"
                  },
                  {
                    "$ref": "#/components/schemas/BulkUpdateBody"
                  }
                ]
              }
            }
          }
        }
      },
      "delete": {
        "summary": "Удалить задачу",
        "tags": [
          "Задачи"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ key, deleted: true }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ key, deleted: true }"
                    }
                  }
                }
              }
            }
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/issues/{key}/prompt.md": {
      "get": {
        "summary": "Промпт задачи в Markdown (SPEC 7.1.9)",
        "tags": [
          "Промпт"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "текст промпта, без обёртки data",
            "content": {
              "text/markdown": {
                "schema": {
                  "type": "string",
                  "description": "Markdown-текст промпта"
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "context",
            "in": "query",
            "required": false,
            "description": "`false` — не включать контекст проекта",
            "schema": {
              "type": "string",
              "enum": [
                "true",
                "false"
              ]
            }
          },
          {
            "name": "checklist",
            "in": "query",
            "required": false,
            "description": "`false` — не включать чек-лист",
            "schema": {
              "type": "string",
              "enum": [
                "true",
                "false"
              ]
            }
          },
          {
            "name": "links",
            "in": "query",
            "required": false,
            "description": "`false` — не включать связи",
            "schema": {
              "type": "string",
              "enum": [
                "true",
                "false"
              ]
            }
          },
          {
            "name": "download",
            "in": "query",
            "required": false,
            "description": "`1` — отдать файлом (Content-Disposition)",
            "schema": {
              "type": "string",
              "enum": [
                "1"
              ]
            }
          }
        ]
      }
    },
    "/issues/{key}/comments": {
      "get": {
        "summary": "Комментарии задачи",
        "tags": [
          "Комментарии"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ comments }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ comments }"
                    }
                  }
                }
              }
            }
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          }
        ]
      },
      "post": {
        "summary": "Добавить комментарий",
        "tags": [
          "Комментарии"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "201": {
            "description": "{ comment }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ comment }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/Comment"
              }
            }
          }
        }
      }
    },
    "/issues/{key}/activity": {
      "get": {
        "summary": "История изменений задачи",
        "tags": [
          "История"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ activity }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ activity }"
                    }
                  }
                }
              }
            }
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/issues/{key}/links": {
      "get": {
        "summary": "Связи задачи с другими задачами",
        "tags": [
          "Связи"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "массив связей",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "массив связей"
                    }
                  }
                }
              }
            }
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          }
        ]
      },
      "post": {
        "summary": "Связать задачу с другой (BLOCKS, BLOCKED_BY, RELATES_TO, DUPLICATES)",
        "tags": [
          "Связи"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "201": {
            "description": "{ link }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ link }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/Link"
              }
            }
          }
        }
      }
    },
    "/links/{id}": {
      "delete": {
        "summary": "Удалить связь",
        "tags": [
          "Связи"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ id, deleted: true }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ id, deleted: true }"
                    }
                  }
                }
              }
            }
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "description": "Идентификатор связи или спринта",
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/sprints": {
      "get": {
        "summary": "Спринты проекта: активный, запланированные, завершённые",
        "tags": [
          "Спринты"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ sprints }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ sprints }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          }
        },
        "parameters": [
          {
            "name": "project",
            "in": "query",
            "required": true,
            "description": "Ключ проекта",
            "schema": {
              "type": "string"
            }
          }
        ]
      },
      "post": {
        "summary": "Создать спринт (один активный на проект)",
        "tags": [
          "Спринты"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "201": {
            "description": "{ sprint }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ sprint }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          }
        },
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/CreateSprint"
              }
            }
          }
        }
      }
    },
    "/sprints/{id}": {
      "get": {
        "summary": "Спринт по идентификатору, со статистикой и составом",
        "tags": [
          "Спринты"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ sprint }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ sprint }"
                    }
                  }
                }
              }
            }
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "description": "Идентификатор связи или спринта",
            "schema": {
              "type": "string"
            }
          }
        ]
      },
      "patch": {
        "summary": "Изменить спринт (название, цель, даты)",
        "tags": [
          "Спринты"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ sprint }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ sprint }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "description": "Идентификатор связи или спринта",
            "schema": {
              "type": "string"
            }
          }
        ],
        "requestBody": {
          "required": false,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/UpdateSprint"
              }
            }
          }
        }
      },
      "delete": {
        "summary": "Удалить спринт (только незапущенный)",
        "tags": [
          "Спринты"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ deleted: true }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ deleted: true }"
                    }
                  }
                }
              }
            }
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "description": "Идентификатор связи или спринта",
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/sprints/{id}/close": {
      "post": {
        "summary": "Жизненный цикл спринта: start фиксирует состав, close закрывает, reopen переоткрывает",
        "tags": [
          "Спринты"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ sprint }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ sprint }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "id",
            "in": "path",
            "required": true,
            "description": "Идентификатор связи или спринта",
            "schema": {
              "type": "string"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/SprintActionBody"
              }
            }
          }
        }
      }
    },
    "/issues/{key}/timer": {
      "get": {
        "summary": "Активный таймер пользователя (один на пользователя)",
        "tags": [
          "Время"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ timer } — null, если таймер не запущен",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ timer } — null, если таймер не запущен"
                    }
                  }
                }
              }
            }
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          }
        ]
      },
      "post": {
        "summary": "Запустить таймер на задаче или остановить текущий (stop — без привязки к задаче)",
        "tags": [
          "Время"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ timer } при start, { entry } при stop",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ timer } при start, { entry } при stop"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          }
        ],
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/TimerAction"
              }
            }
          }
        }
      }
    },
    "/reports/summary": {
      "get": {
        "summary": "Сводка отчёта за период: статусы, типы, метки, время vs оценки, затяжные и «застрявшие»",
        "tags": [
          "Отчёты"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ report }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ report }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          }
        },
        "parameters": [
          {
            "name": "project",
            "in": "query",
            "required": false,
            "description": "Ключ проекта; без него — по всем проектам",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "from",
            "in": "query",
            "required": false,
            "description": "Начало периода, `YYYY-MM-DD` (по умолчанию — месяц назад)",
            "schema": {
              "type": "string",
              "format": "date"
            }
          },
          {
            "name": "to",
            "in": "query",
            "required": false,
            "description": "Конец периода, `YYYY-MM-DD` (по умолчанию — сегодня)",
            "schema": {
              "type": "string",
              "format": "date"
            }
          },
          {
            "name": "stuckDays",
            "in": "query",
            "required": false,
            "description": "Порог «застрявших» задач в статусе «В работе», дней (по умолчанию 3)",
            "schema": {
              "type": "integer",
              "default": 3
            }
          },
          {
            "name": "format",
            "in": "query",
            "required": false,
            "description": "`md` — отдать отчётом файлом в Markdown (SPEC 7.3.3), вместо JSON",
            "schema": {
              "type": "string",
              "enum": [
                "md"
              ]
            }
          }
        ]
      }
    },
    "/labels": {
      "get": {
        "summary": "Список меток",
        "tags": [
          "Метки"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ labels }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ labels }"
                    }
                  }
                }
              }
            }
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          }
        }
      },
      "post": {
        "summary": "Создать метку",
        "tags": [
          "Метки"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "201": {
            "description": "{ label }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ label }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          }
        },
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/CreateLabel"
              }
            }
          }
        }
      }
    },
    "/projects": {
      "get": {
        "summary": "Список проектов",
        "tags": [
          "Проекты"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ projects }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ projects }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          }
        },
        "parameters": [
          {
            "name": "includeArchived",
            "in": "query",
            "required": false,
            "description": "`true` — включить архивные проекты",
            "schema": {
              "type": "string",
              "enum": [
                "true"
              ]
            }
          }
        ]
      },
      "post": {
        "summary": "Создать проект",
        "tags": [
          "Проекты"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "201": {
            "description": "{ project }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ project }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          }
        },
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/CreateProject"
              }
            }
          }
        }
      }
    },
    "/projects/{key}": {
      "get": {
        "summary": "Проект по ключу",
        "tags": [
          "Проекты"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ project }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ project }"
                    }
                  }
                }
              }
            }
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          }
        ]
      },
      "patch": {
        "summary": "Изменить проект; архивирование — { archived }",
        "tags": [
          "Проекты"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ project }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ project }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          }
        ],
        "requestBody": {
          "required": false,
          "content": {
            "application/json": {
              "schema": {
                "oneOf": [
                  {
                    "$ref": "#/components/schemas/UpdateProject"
                  },
                  {
                    "$ref": "#/components/schemas/ArchiveBody"
                  }
                ]
              }
            }
          }
        }
      },
      "delete": {
        "summary": "Удалить проект (нужен confirm с ключом проекта)",
        "tags": [
          "Проекты"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ key, deleted: true }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ key, deleted: true }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          },
          "404": {
            "$ref": "#/components/responses/NotFound"
          }
        },
        "parameters": [
          {
            "name": "key",
            "in": "path",
            "required": true,
            "description": "Ключ задачи или проекта, например ACM-12",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "confirm",
            "in": "query",
            "required": true,
            "description": "Ключ проекта как подтверждение удаления",
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/search": {
      "get": {
        "summary": "Быстрый поиск по задачам",
        "tags": [
          "Задачи"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "{ query, issues }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ query, issues }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          }
        },
        "parameters": [
          {
            "name": "q",
            "in": "query",
            "required": false,
            "description": "Поисковый запрос",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "limit",
            "in": "query",
            "required": false,
            "description": "Максимум результатов (по умолчанию 20, не больше 100)",
            "schema": {
              "type": "integer",
              "default": 20,
              "maximum": 100
            }
          }
        ]
      }
    },
    "/export": {
      "get": {
        "summary": "Файл выгрузки (SPEC 6.6): проект в любом формате, все данные инсталляции — только JSON, одна задача — по `issue`",
        "tags": [
          "Импорт/экспорт"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "200": {
            "description": "Файл с заголовками Content-Type и Content-Disposition: attachment",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "Файл с заголовками Content-Type и Content-Disposition: attachment"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          }
        },
        "parameters": [
          {
            "name": "format",
            "in": "query",
            "required": true,
            "description": "Формат файла",
            "schema": {
              "type": "string",
              "enum": [
                "json",
                "md",
                "csv"
              ]
            }
          },
          {
            "name": "project",
            "in": "query",
            "required": false,
            "description": "Ключ проекта; без него — все данные (только формат json, бэкап SPEC 7.1.10)",
            "schema": {
              "type": "string"
            }
          },
          {
            "name": "issue",
            "in": "query",
            "required": false,
            "description": "Ключ задачи — выгрузить одну задачу (SPEC 7.2.5)",
            "schema": {
              "type": "string"
            }
          }
        ]
      }
    },
    "/import": {
      "post": {
        "summary": "Импорт .md/.csv/.json (SPEC 6.6): сначала предпросмотр через dryRun, затем создание одной транзакцией",
        "tags": [
          "Импорт/экспорт"
        ],
        "security": [
          {
            "sessionCookie": []
          }
        ],
        "responses": {
          "201": {
            "description": "{ parsed, created, skipped, errors: [{ line, message }], preview: первые 10 строк разбора }",
            "content": {
              "application/json": {
                "schema": {
                  "type": "object",
                  "required": [
                    "data"
                  ],
                  "properties": {
                    "data": {
                      "type": "object",
                      "description": "{ parsed, created, skipped, errors: [{ line, message }], preview: первые 10 строк разбора }"
                    }
                  }
                }
              }
            }
          },
          "400": {
            "$ref": "#/components/responses/ValidationFailed"
          },
          "401": {
            "$ref": "#/components/responses/Unauthorized"
          }
        },
        "requestBody": {
          "required": true,
          "content": {
            "application/json": {
              "schema": {
                "$ref": "#/components/schemas/ImportBody"
              }
            }
          }
        }
      }
    }
  }
}
```
