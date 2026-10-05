import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { isValidProjectKey, normalizeProjectKey } from "@/lib/labels";
import { POSITION_STEP } from "@/lib/constants";
import { createProjectSchema, updateProjectSchema, type CreateProjectInput, type UpdateProjectInput } from "@/lib/validation";
import { zodFields } from "@/lib/validation";
import { getCurrentUser } from "./current-user";

export type ProjectListItem = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  color: string;
  repoUrl: string | null;
  stackNotes: string | null;
  wipLimit: number | null;
  archived: boolean;
  position: number;
  issueCount: number;
  openCount: number;
  overdueCount: number;
  doneCount: number;
  updatedAt: Date;
};

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/** Проекты со счётчиками задач для дашборда (SPEC 7.1.2). */
export async function listProjects(options: { includeArchived?: boolean } = {}): Promise<ProjectListItem[]> {
  const where: Prisma.ProjectWhereInput = options.includeArchived ? {} : { archived: false };

  const projects = await prisma.project.findMany({
    where,
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    include: {
      issues: {
        select: { status: true, dueDate: true, completedAt: true },
      },
    },
  });

  const today = startOfToday().getTime();

  return projects.map((project) => {
    const issues = project.issues;
    return {
      id: project.id,
      key: project.key,
      name: project.name,
      description: project.description,
      color: project.color,
      repoUrl: project.repoUrl,
      stackNotes: project.stackNotes,
      wipLimit: project.wipLimit,
      archived: project.archived,
      position: project.position,
      issueCount: issues.length,
      openCount: issues.filter((i) => i.status !== "DONE" && i.status !== "CANCELED").length,
      doneCount: issues.filter((i) => i.status === "DONE").length,
      overdueCount: issues.filter(
        (i) =>
          i.dueDate !== null &&
          i.status !== "DONE" &&
          i.status !== "CANCELED" &&
          i.dueDate.getTime() < today,
      ).length,
      updatedAt: project.updatedAt,
    };
  });
}

export async function getProjectByKey(key: string) {
  const project = await prisma.project.findUnique({ where: { key: key.toUpperCase() } });
  if (!project) throw AppError.notFound(`Проект ${key.toUpperCase()}`);
  return project;
}

export async function getProjectById(id: string) {
  const project = await prisma.project.findUnique({ where: { id } });
  if (!project) throw AppError.notFound("Проект");
  return project;
}

/** Находит проект по ключу или по названию — для быстрого добавления. */
export async function findProjectByQuery(query: string) {
  const normalizedKey = normalizeProjectKey(query);
  const byKey = normalizedKey ? await prisma.project.findUnique({ where: { key: normalizedKey } }) : null;
  if (byKey) return byKey;

  const candidates = await prisma.project.findMany({
    where: { archived: false, name: { contains: query } },
    orderBy: { createdAt: "asc" },
  });
  if (candidates.length === 0) return null;

  // Точное совпадение без учёта регистра приоритетнее частичного.
  const lower = query.toLowerCase();
  return candidates.find((p) => p.name.toLowerCase() === lower) ?? candidates[0] ?? null;
}

export async function createProject(input: CreateProjectInput): Promise<ProjectListItem> {
  const parsed = createProjectSchema.safeParse(input);
  if (!parsed.success) {
    throw AppError.validation(parsed.error.issues[0]?.message ?? "Некорректные данные", zodFields(parsed.error));
  }

  const data = parsed.data;
  if (!isValidProjectKey(data.key)) {
    throw AppError.validation("Ключ проекта: 2–8 символов, латиница и цифры", { key: "Некорректный ключ" });
  }

  const existing = await prisma.project.findUnique({ where: { key: data.key } });
  if (existing) {
    throw AppError.conflict(`Проект с ключом ${data.key} уже существует`);
  }

  const user = await getCurrentUser();
  const last = await prisma.project.findFirst({ orderBy: { position: "desc" }, select: { position: true } });

  const project = await prisma.project.create({
    data: {
      name: data.name,
      key: data.key,
      description: data.description ?? null,
      color: data.color,
      repoUrl: data.repoUrl ?? null,
      stackNotes: data.stackNotes ?? null,
      wipLimit: data.wipLimit ?? null,
      position: (last?.position ?? 0) + POSITION_STEP,
      ownerId: user.id,
    },
  });

  const list = await listProjects({ includeArchived: true });
  const created = list.find((p) => p.id === project.id);
  if (!created) throw new AppError("INTERNAL", "Проект создан, но не найден");
  return created;
}

export async function updateProject(id: string, input: UpdateProjectInput) {
  const parsed = updateProjectSchema.safeParse(input);
  if (!parsed.success) {
    throw AppError.validation(parsed.error.issues[0]?.message ?? "Некорректные данные", zodFields(parsed.error));
  }

  const project = await getProjectById(id);
  const data = parsed.data;

  if (data.key && data.key !== project.key) {
    if (!isValidProjectKey(data.key)) {
      throw AppError.validation("Ключ проекта: 2–8 символов, латиница и цифры", { key: "Некорректный ключ" });
    }
    const conflict = await prisma.project.findUnique({ where: { key: data.key } });
    if (conflict) throw AppError.conflict(`Проект с ключом ${data.key} уже существует`);

    // Ключ входит в ключи задач (ACM-1), поэтому переименованиеkey
    // меняет ключи всех задач проекта одной транзакцией.
    const issues = await prisma.issue.findMany({ where: { projectId: id }, select: { id: true, number: true } });
    await prisma.$transaction(async (tx) => {
      await tx.project.update({ where: { id }, data: { key: data.key } });
      for (const issue of issues) {
        await tx.issue.update({
          where: { id: issue.id },
          data: { key: `${data.key}-${issue.number}` },
        });
      }
    });
  }

  return prisma.project.update({
    where: { id },
    data: {
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.key !== undefined ? { key: data.key } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.color !== undefined ? { color: data.color } : {}),
      ...(data.repoUrl !== undefined ? { repoUrl: data.repoUrl } : {}),
      ...(data.stackNotes !== undefined ? { stackNotes: data.stackNotes } : {}),
      ...(data.wipLimit !== undefined ? { wipLimit: data.wipLimit } : {}),
    },
  });
}

export async function setProjectArchived(id: string, archived: boolean) {
  const project = await getProjectById(id);
  if (project.archived === archived) return project;
  return prisma.project.update({ where: { id }, data: { archived } });
}

export async function deleteProject(id: string, confirmKey: string) {
  const project = await getProjectById(id);
  if (project.key !== normalizeProjectKey(confirmKey)) {
    throw AppError.validation("Ключ проекта введён неверно", { confirmKey: "Не совпадает" });
  }

  const issueCount = await prisma.issue.count({ where: { projectId: id } });
  if (issueCount > 0) {
    throw AppError.conflict(
      `В проекте ${issueCount} задач. Удаление возможно только после очистки или через архивирование.`,
    );
  }

  await prisma.project.delete({ where: { id } });
}

export async function reorderProjects(orderedIds: string[]) {
  await prisma.$transaction(
    orderedIds.map((id, index) =>
      prisma.project.update({ where: { id }, data: { position: (index + 1) * POSITION_STEP } }),
    ),
  );
}

export async function getLabelOptions() {
  return prisma.label.findMany({ orderBy: { name: "asc" } });
}






