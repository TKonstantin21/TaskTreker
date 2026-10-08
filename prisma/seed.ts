/**
 * Seed для этапа A: один пользователь, два проекта, метки, задачи во всех
 * статусах, чеклисты и сохранённое представление.
 *
 * Идемпотентен: повторный запуск пересоздаёт демо-данные, не дублируя их.
 */
import { PrismaClient, type IssueStatus, type IssueType, type Priority } from "@prisma/client";
import { hashPassword } from "../src/lib/auth";

const prisma = new PrismaClient();

const USER_EMAIL = "me@local.dev";
/** Демо-пароль владельца; переопределяется переменной SEED_PASSWORD. */
const USER_PASSWORD = process.env.SEED_PASSWORD ?? "demo-tasktreker";

type SeedTask = {
  title: string;
  description?: string;
  status: IssueStatus;
  type: IssueType;
  priority: Priority;
  estimateMin?: number;
  dueInDays?: number;
  labels?: string[];
  checklist?: { text: string; done: boolean }[];
};

function dueDate(days: number | undefined): Date | null {
  if (days === undefined) return null;
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return date;
}

/** Дата через N дней от сегодня (может быть отрицательной). */
function dayOffset(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date;
}

/** Дата по смещению от сегодня в N-й час с минутами. */
function dayAtHour(dayOffset0: number, hour: number, minute = 0): Date {
  const date = dayOffset(dayOffset0);
  date.setHours(hour, minute, 0, 0);
  return date;
}

const LABEL_DEFS = [
  { name: "urgent", color: "#ef4444" },
  { name: "backend", color: "#3b82f6" },
  { name: "frontend", color: "#22c55e" },
  { name: "bug", color: "#f97316" },
  { name: "docs", color: "#a855f7" },
  { name: "refactor", color: "#14b8a6" },
];

type SeedProject = {
  key: string;
  name: string;
  description: string;
  color: string;
  repoUrl: string;
  stackNotes: string;
  wipLimit: number;
  tasks: SeedTask[];
};

const PROJECT_DEFS: SeedProject[] = [
  {
    key: "ACM",
    name: "Acme SaaS",
    description: "Лендинг + личный кабинет на Next.js.",
    color: "#6366f1",
    repoUrl: "https://github.com/example/acme-saas",
    stackNotes: "Next.js App Router, Prisma + SQLite, Tailwind 4, Zod.",
    wipLimit: 8,
    tasks: [
      {
        title: "Сверстать лендинг по макету",
        description:
          "Секции: hero, преимущества, тарифы, FAQ.\n\n- [ ] адаптив 360px\n- [ ] тёмная тема",
        status: "IN_PROGRESS",
        type: "FEATURE",
        priority: "HIGH",
        estimateMin: 240,
        dueInDays: 2,
        labels: ["frontend"],
        checklist: [
          { text: "Секция hero", done: true },
          { text: "Секция тарифов", done: false },
          { text: "Мобильная адаптация", done: false },
        ],
      },
      {
        title: "Исправить падение при длинных названиях задач",
        description: "На доске карточка выезжает за границу колонки при >60 символах.",
        status: "TODO",
        type: "BUG",
        priority: "URGENT",
        estimateMin: 45,
        dueInDays: 0,
        labels: ["urgent", "bug", "frontend"],
      },
      {
        title: "Поднять CI с линтером и типами",
        status: "TODO",
        type: "CHORE",
        priority: "MEDIUM",
        estimateMin: 60,
        labels: ["backend"],
      },
      {
        title: "Экспорт задач в Markdown",
        description: "Кнопка «Скачать .md» уже есть, нужен экспорт всего проекта.",
        status: "BACKLOG",
        type: "FEATURE",
        priority: "LOW",
        estimateMin: 90,
        labels: ["docs"],
      },
      {
        title: "Настроить домены и HTTPS",
        status: "DONE",
        type: "CHORE",
        priority: "MEDIUM",
        estimateMin: 30,
        labels: ["backend"],
        checklist: [{ text: "Привязать домен", done: true }],
      },
      {
        title: "Провести рефакторинг сервиса задач",
        status: "BACKLOG",
        type: "TASK",
        priority: "LOWEST",
        estimateMin: 180,
        labels: ["refactor", "backend"],
      },
      {
        title: "Отменить эксперимент с WebSocket",
        status: "CANCELED",
        type: "CHORE",
        priority: "LOW",
      },
    ],
  },
  {
    key: "TT",
    name: "TaskTreker",
    description: "Сам трекер задач: MVP без авторизации.",
    color: "#0ea5e9",
    repoUrl: "https://github.com/example/tasktreker",
    stackNotes: "Next.js 15, Prisma 6, SQLite, dnd-kit, Radix.",
    wipLimit: 3,
    tasks: [
      {
        title: "Кнопка «Скопировать промпт» на карточке задачи",
        description: "Промпт должен копироваться одним кликом и показывать подтверждение.",
        status: "IN_REVIEW",
        type: "FEATURE",
        priority: "HIGH",
        estimateMin: 30,
        dueInDays: 1,
        labels: ["frontend", "urgent"],
        checklist: [
          { text: "Копирование через navigator.clipboard", done: true },
          { text: "Тост с подтверждением", done: true },
          { text: "Fallback для insecure-origin", done: false },
        ],
      },
      {
        title: "Горячие клавиши: n, g d, /, ?",
        status: "DONE",
        type: "FEATURE",
        priority: "MEDIUM",
        estimateMin: 60,
        labels: ["frontend"],
      },
      {
        title: "Список задач с виртуализацией",
        status: "IN_PROGRESS",
        type: "TASK",
        priority: "HIGH",
        estimateMin: 120,
        labels: ["frontend"],
      },
      {
        title: "Импорт задач из CSV",
        status: "BACKLOG",
        type: "FEATURE",
        priority: "LOW",
        estimateMin: 120,
      },
      {
        title: "Синхронизация с GitHub Issues",
        status: "BACKLOG",
        type: "FEATURE",
        priority: "MEDIUM",
        estimateMin: 240,
        labels: ["backend"],
      },
    ],
  },
];

async function main() {
  const user = await prisma.user.upsert({
    where: { email: USER_EMAIL },
    update: { passwordHash: await hashPassword(USER_PASSWORD) },
    create: {
      email: USER_EMAIL,
      name: "Freelancer",
      passwordHash: await hashPassword(USER_PASSWORD),
    },
  });

  await prisma.settings.upsert({
    where: { userId: user.id },
    update: {},
    create: { userId: user.id, theme: "system", boardSort: "manual" },
  });

  const labels = new Map<string, string>();
  for (const def of LABEL_DEFS) {
    const label = await prisma.label.upsert({
      where: { name: def.name },
      update: { color: def.color },
      create: { name: def.name, color: def.color },
    });
    labels.set(def.name, label.id);
  }

  // Чистим только демо-проекты: чужие данные не трогаем.
  await prisma.project.deleteMany({ where: { key: { in: PROJECT_DEFS.map((p) => p.key) } } });

  /** id задач демо-проектов по ключу — для спринтов, таймеров и правил. */
  const issueIdByKey = new Map<string, string>();

  for (const [projectIndex, def] of PROJECT_DEFS.entries()) {
    const project = await prisma.project.create({
      data: {
        key: def.key,
        name: def.name,
        description: def.description,
        color: def.color,
        repoUrl: def.repoUrl,
        stackNotes: def.stackNotes,
        wipLimit: def.wipLimit,
        ownerId: user.id,
        position: (projectIndex + 1) * 1000,
      },
    });

    const perStatus = new Map<IssueStatus, number>();

    for (const [index, task] of def.tasks.entries()) {
      const number = index + 1;
      const position = ((perStatus.get(task.status) ?? 0) + 1) * 1000;
      perStatus.set(task.status, (perStatus.get(task.status) ?? 0) + 1);

      const issue = await prisma.issue.create({
        data: {
          projectId: project.id,
          number,
          key: `${project.key}-${number}`,
          title: task.title,
          description: task.description ?? null,
          type: task.type,
          status: task.status,
          priority: task.priority,
          position,
          estimateMin: task.estimateMin ?? null,
          dueDate: dueDate(task.dueInDays),
          startedAt: task.status === "IN_PROGRESS" || task.status === "IN_REVIEW" || task.status === "DONE" ? new Date() : null,
          completedAt: task.status === "DONE" ? new Date() : null,
          labels: {
            connect: (task.labels ?? []).flatMap((name) => {
              const id = labels.get(name);
              return id ? [{ id }] : [];
            }),
          },
          checklist: {
            create: (task.checklist ?? []).map((item, itemIndex) => ({
              text: item.text,
              done: item.done,
              position: (itemIndex + 1) * 1000,
            })),
          },
        },
      });
      issueIdByKey.set(`${project.key}-${number}`, issue.id);
    }
  }

  // ---- СПЕЦ 7.3: спринты, таймеры, шаблоны и повторяющиеся задачи ----

  const acmeProject = await prisma.project.findUnique({ where: { key: "ACM" } });
  const ttProject = await prisma.project.findUnique({ where: { key: "TT" } });

  if (acmeProject) {
    // Завершённый спринт: статистика фиксируется в meta (closeStats) при закрытии.
    const closedSprint = await prisma.sprint.create({
      data: {
        projectId: acmeProject.id,
        name: "Спринт 3",
        goal: "Лендинг и инфраструктура",
        startsAt: dayOffset(-21),
        endsAt: dayOffset(-7),
        startedAt: dayOffset(-21),
        closedAt: dayOffset(-7),
        meta: JSON.stringify({
          startSnapshot: [issueIdByKey.get("ACM-5")].filter(Boolean),
          closeStats: { total: 1, done: 1, open: 0, spentMin: 30 },
        }),
      },
    });
    const acme5 = issueIdByKey.get("ACM-5");
    if (acme5) {
      await prisma.issue.update({ where: { id: acme5 }, data: { sprintId: closedSprint.id } });
    }

    // Активный спринт: состав зафиксирован при старте (startSnapshot в meta).
    const activeSprint = await prisma.sprint.create({
      data: {
        projectId: acmeProject.id,
        name: "Спринт 4",
        goal: "Добить Acme SaaS к релизу",
        startsAt: dayOffset(-1),
        endsAt: dayOffset(13),
        startedAt: dayOffset(-1),
        meta: JSON.stringify({
          startSnapshot: ["ACM-1", "ACM-2", "ACM-3"]
            .map((key) => issueIdByKey.get(key))
            .filter((id): id is string => Boolean(id)),
        }),
      },
    });
    await prisma.issue.updateMany({
      where: { key: { in: ["ACM-1", "ACM-2", "ACM-3"] } },
      data: { sprintId: activeSprint.id },
    });

    // Планируемый спринт — следующий после активного.
    await prisma.sprint.create({
      data: {
        projectId: acmeProject.id,
        name: "Спринт 5",
        goal: "Платёжный модуль",
        startsAt: dayOffset(14),
        endsAt: dayOffset(28),
      },
    });

    // Время по ACM-1: активная сессия + завершённые записи (spent = SUM записей).
    const acme1 = issueIdByKey.get("ACM-1");
    if (acme1) {
      await prisma.timeEntry.create({
        data: {
          issueId: acme1,
          minutes: 0,
          startedAt: new Date(Date.now() - 1000 * 60 * 25), // таймер идёт 25 минут
          endedAt: null,
          note: "Активная сессия",
        },
      });
      await prisma.timeEntry.create({
        data: {
          issueId: acme1,
          minutes: 90,
          startedAt: dayAtHour(-1, 10, 0),
          endedAt: dayAtHour(-1, 12, 30),
          note: "Секции hero и тарифы",
        },
      });
      await prisma.timeEntry.create({
        data: {
          issueId: acme1,
          minutes: 45,
          startedAt: dayAtHour(-1, 14, 0),
          endedAt: dayAtHour(-1, 15, 0),
          note: "Адаптив 360px",
        },
      });
    }

    // Повторяющаяся задача: предыдущий экземпляр закреплён за правилом,
    // при открытии доски spawnDueRecurring создаст новый и закроет старый (SPEC 7.3.5).
    const weeklyRule = await prisma.recurringRule.create({
      data: {
        projectId: acmeProject.id,
        title: "Еженедельный отчёт клиенту",
        description: "Собрать выгрузку по потраченному времени и закрытым задачам.",
        type: "CHORE",
        priority: "MEDIUM",
        estimateMin: 30,
        labels: JSON.stringify(["docs"]),
        frequency: "WEEKLY",
        interval: 1,
        weekdays: JSON.stringify([1]),
        nextAt: dayOffset(-1),
        lastPeriod: null,
        active: true,
      },
    });
    const docsLabel = labels.get("docs");
    await prisma.issue.create({
      data: {
        projectId: acmeProject.id,
        number: 8,
        key: "ACM-8",
        title: "Еженедельный отчёт клиенту",
        description: "Выгрузка по времени и закрытым задачам за неделю.",
        type: "CHORE",
        status: "IN_PROGRESS",
        priority: "MEDIUM",
        estimateMin: 30,
        position: 8000,
        startedAt: dayOffset(-2),
        recurringRuleId: weeklyRule.id,
        labels: docsLabel ? { connect: [{ id: docsLabel }] } : undefined,
      },
    });

    // Пользовательский шаблон — аналог «Сохранить как шаблон» из ACM-1.
    await prisma.template.create({
      data: {
        title: "Вёрстка лендинга",
        body: "Секции: hero, преимущества, тарифы, FAQ.\n\n- [ ] адаптив 360px\n- [ ] тёмная тема",
        type: "FEATURE",
        labels: JSON.stringify(["frontend"]),
      },
    });
  }

  if (ttProject) {
    await prisma.sprint.create({
      data: {
        projectId: ttProject.id,
        name: "Этап 3",
        goal: "Спринты, время и отчёты",
        startsAt: dayOffset(0),
        endsAt: dayOffset(14),
      },
    });
  }

  const acme = await prisma.project.findUnique({ where: { key: "ACM" } });
  if (acme) {
    await prisma.savedView.upsert({
      where: { userId_name: { userId: user.id, name: "Горящие задачи" } },
      update: {},
      create: {
        userId: user.id,
        name: "Горящие задачи",
        projectId: acme.id,
        filters: JSON.stringify({
          statuses: ["IN_PROGRESS", "IN_REVIEW"],
          priorities: ["URGENT", "HIGH"],
          labels: [],
          labelMode: "any",
          search: "",
          due: "",
        }),
      },
    });
  }

  const counts = {
    projects: await prisma.project.count(),
    issues: await prisma.issue.count(),
    labels: await prisma.label.count(),
    views: await prisma.savedView.count(),
    sprints: await prisma.sprint.count(),
    timeEntries: await prisma.timeEntry.count(),
    templates: await prisma.template.count(),
    recurringRules: await prisma.recurringRule.count(),
  };

  console.log("Seed готов:", counts);
  console.log("Проекты:", (await prisma.project.findMany({ select: { key: true } })).map((p) => p.key).join(", "));
  console.log(`Вход: ${USER_EMAIL} / ${USER_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });