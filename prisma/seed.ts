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

      await prisma.issue.create({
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
    }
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