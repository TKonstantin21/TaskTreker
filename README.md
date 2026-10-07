# TaskTreker

Трекер задач для вайбкодера-фрилансера, в котором **задача = готовый промпт для ИИ-агента**.
Заполняете задачу как обычный трекер (доска, метки, приоритеты, чек-лист), а затем одной кнопкой
получаете структурированный промпт с контекстом проекта (репозиторий, стек, дедлайн, чек-лист) —
и вставляете его своему агенту.

## Что умеет

- **Доска и список** по статусам (`BACKLOG → TODO → IN_PROGRESS → IN_REVIEW → DONE`), drag & drop с дробной сортировкой `position`.
- **Быстрое добавление одной строкой** с токенами: проект, метки, приоритет, дедлайн, оценка, тип задачи.
- **Фильтры, поиск и сохранённые представления** — состояние живёт в query-параметрах ссылки.
- **Промпт задачи** (SPEC 7.1.9): просмотр, копирование в буфер, скачивание в `.md`.
- **Чек-лист, метки, оценка в минутах, дедлайн, связи между задачами** (`BLOCKS`, `BLOCKED_BY`, `RELATES_TO`, `DUPLICATES`).
- **Комментарии (Markdown) и лента активности** по каждой задаче.
- **Проекты** с ключом, цветом, репозиторием, стеком и WIP-лимитом колонки.
- **Сессионная авторизация** и закрытый REST API `/api/v1/*` под той же cookie.

## Стек

Next.js 15 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS 4 · Prisma 6 + SQLite · Zod · Vitest

## Быстрый старт (5 шагов)

```bash
# 1. клонирование
git clone <url-репозитория> tasktreker && cd tasktreker

# 2. зависимости
npm install

# 3. миграции (создаст prisma/dev.db и применит все миграции)
npm run db:migrate

# 4. демо-данные: 2 проекта, ~40 задач, метки, пользователь
npm run db:seed

# 5. запуск
npm run dev
```

Откройте [http://localhost:3000](http://localhost:3000) и войдите:

```
email:    me@local.dev
password: demo-tasktreker
```

## Переменные окружения

Скопируйте `.env.example` в `.env` и поправьте при необходимости:

| Переменная | Назначение | По умолчанию |
|---|---|---|
| `DATABASE_URL` | строка подключения Prisma к SQLite (`file:./dev.db` относительно папки `prisma/`) | `file:./dev.db` |
| `AUTH_SECRET` | секрет подписи сессионной cookie; **обязательна в production**, в dev используется встроенный секрет | `dev-secret-change-me` |
| `SEED_PASSWORD` | пароль демо-пользователя `me@local.dev`, создаётся `npm run db:seed` | `demo-tasktreker` |

Сгенерировать крепкий секрет:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

## Типовой сценарий

1. **Вход** → `/login`, демо-доступ выше (регистрация тоже открыта).
2. **Доска проекта** `/projects/KEY` — карточки по колонкам, WIP-лимит подсвечивает перегруженную колонку.
3. **Добавить задачу** — клавиша быстрого ввода, строка вида:

   ```
   ACM @проект #клиент-acme !URGENT @пт ?120 баг -- Описать шаги воспроизведения
   ```

   | Токен | Значение |
   |---|---|
   | `@Acme Landing` / `@ACM` | проект (по ключу или названию); `@2026-03-01`, `@пн`, `@завтра` — дедлайн |
   | `#метка` | метка (список создаётся на лету) |
   | `!URGENT` `!HIGH` `!MEDIUM` `!LOW` `!LOWEST` | приоритет |
   | `?120` | оценка в минутах (кратно 5) |
   | `баг` / `фича` / `задача` / `регламентная` | тип задачи |
   | `#!` | создать сразу в бэклоге |
   | `--` | дальше — многострочное описание |

4. **Открыть задачу** `/tasks/KEY` — свойства, чек-лист, комментарии, связи, активность.
5. **Собрать промпт** — кнопка «Собрать промпт» → «Скопировать» или «Скачать .md», затем вставить в ИИ-агента.
6. **Фильтры и поиск** — строка фильтров на доске; ссылка с фильтрами шарится как есть.

## Команды

| Команда | Что делает |
|---|---|
| `npm run dev` | dev-сервер на `:3000` |
| `npm run build` / `npm start` | production-сборка и запуск |
| `npm run verify` | **приёмка изменений**: `typecheck` + `lint` + `test:coverage` (порог 80 % по `src/lib`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run test` / `npm run test:watch` | Vitest без покрытия (115 тестов) |
| `npm run test:coverage` | тесты + отчёт покрытия по `src/lib` (`coverage/`) |
| `npm run db:migrate` | `prisma migrate dev` — применить миграции |
| `npm run db:seed` | демо-данные |
| `npm run db:reset` | сброс и пересоздание базы |
| `npm run db:studio` | Prisma Studio |
| `npm run db:backup` | бэкап SQLite в `backups/` (`scripts/backup.ts`) |
| `npm run docs:api` | перегенерировать `docs/API.md` из Zod-схем |

## Структура

```
src/
  app/            App Router: страницы (app), server actions, REST API (api/v1)
  components/     UI: board/, issue/, layout/, ui/
  lib/            чистая логика: quick-add, prompt, validation, constants, filter-params
  server/services слой данных поверх Prisma: issues, projects, labels, comments, links, activity
prisma/           schema.prisma, миграции, seed
scripts/          backup.ts (бэкап SQLite), gen-api-docs.ts (docs/API.md)
.github/          CI: npm run verify + npm run build
docs/SPEC.md      техническое задание (этапы 0–4)
tests/            Vitest
```

## Документация

- [`docs/SPEC.md`](docs/SPEC.md) — ТЗ: форматы данных, API, сценарии, план этапов и приёмка.
- [`docs/DEPLOY.md`](docs/DEPLOY.md) — деплой: сборка, автозапуск, обратный прокси, бэкапы, откат миграций.
- [`docs/API.md`](docs/API.md) — OpenAPI-схема `/api/v1` (генерируется из Zod-схем: `npm run docs:api`).
- [`docs/KNOWN_ISSUES.md`](docs/KNOWN_ISSUES.md) — известные ограничения и долги.

## Статус реализации

Этапы 0–1 ТЗ сданы (тег `v1.0.0-stage1`): проекты, доска/список, фильтры, быстрое добавление,
промпт, чек-листы, метки, REST API, авторизация. Этап 2 закрыт частично — комментарии, лента
активности и связи работают, импорт/экспорт не реализован. Этапы 3–4 (спринты, тайм-трекинг,
отчёты) не начаты. Подробности — `docs/KNOWN_ISSUES.md`.
