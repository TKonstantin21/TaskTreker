import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { colorForLabel, normalizeLabelName } from "@/lib/labels";
import { createLabelSchema, updateLabelSchema, zodFields } from "@/lib/validation";

export type LabelDto = { id: string; name: string; color: string; issueCount: number };

export async function listLabels(): Promise<LabelDto[]> {
  const labels = await prisma.label.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { issues: true } } },
  });

  return labels.map((label) => ({
    id: label.id,
    name: label.name,
    color: label.color,
    issueCount: label._count.issues,
  }));
}

export async function createLabel(input: { name: string; color?: string }): Promise<LabelDto> {
  const parsed = createLabelSchema.safeParse(input);
  if (!parsed.success) {
    throw AppError.validation(parsed.error.issues[0]?.message ?? "Некорректная метка", zodFields(parsed.error));
  }

  const name = normalizeLabelName(parsed.data.name);
  if (!name) throw AppError.validation("Имя метки обязательно", { name: "Имя метки обязательно" });

  const existing = await prisma.label.findUnique({ where: { name } });
  if (existing) throw AppError.conflict(`Метка «${name}» уже существует`);

  const label = await prisma.label.create({
    data: { name, color: parsed.data.color ?? colorForLabel(name) },
    include: { _count: { select: { issues: true } } },
  });

  return { id: label.id, name: label.name, color: label.color, issueCount: label._count.issues };
}

export async function updateLabel(
  id: string,
  input: { name?: string; color?: string },
): Promise<LabelDto> {
  const parsed = updateLabelSchema.safeParse(input);
  if (!parsed.success) {
    throw AppError.validation(parsed.error.issues[0]?.message ?? "Некорректная метка", zodFields(parsed.error));
  }

  const existing = await prisma.label.findUnique({ where: { id } });
  if (!existing) throw AppError.notFound("Метка");

  const name = parsed.data.name !== undefined ? normalizeLabelName(parsed.data.name) : undefined;
  if (parsed.data.name !== undefined && !name) {
    throw AppError.validation("Имя метки обязательно", { name: "Имя метки обязательно" });
  }
  if (name && name !== existing.name) {
    const conflict = await prisma.label.findUnique({ where: { name } });
    if (conflict) throw AppError.conflict(`Метка «${name}» уже существует`);
  }

  const label = await prisma.label.update({
    where: { id },
    data: {
      ...(name ? { name } : {}),
      ...(parsed.data.color !== undefined ? { color: parsed.data.color } : {}),
    },
    include: { _count: { select: { issues: true } } },
  });

  return { id: label.id, name: label.name, color: label.color, issueCount: label._count.issues };
}

/** Удаление метки снимает её со всех задач (каскад через m2m). */
export async function deleteLabel(id: string): Promise<{ name: string; detached: number }> {
  const existing = await prisma.label.findUnique({
    where: { id },
    include: { _count: { select: { issues: true } } },
  });
  if (!existing) throw AppError.notFound("Метка");

  const detached = existing._count.issues;
  await prisma.label.delete({ where: { id } });
  return { name: existing.name, detached };
}

export async function listSavedViews(userId: string) {
  return prisma.savedView.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, filters: true, projectId: true },
  });
}

export async function createSavedView(userId: string, name: string, filters: unknown) {
  const trimmed = name.trim();
  if (trimmed.length === 0) throw AppError.validation("Название представления обязательно");
  if (trimmed.length > 60) throw AppError.validation("Название длиннее 60 символов");

  const existing = await prisma.savedView.findUnique({ where: { userId_name: { userId, name: trimmed } } });
  if (existing) throw AppError.conflict(`Представление «${trimmed}» уже существует`);

  return prisma.savedView.create({
    data: {
      userId,
      name: trimmed,
      filters: JSON.stringify(filters ?? {}),
      projectId: typeof (filters as { projectId?: string } | undefined)?.projectId === "string"
        ? (filters as { projectId?: string }).projectId ?? null
        : null,
    },
    select: { id: true, name: true, filters: true, projectId: true },
  });
}

export async function deleteSavedView(userId: string, id: string) {
  const view = await prisma.savedView.findFirst({ where: { id, userId } });
  if (!view) throw AppError.notFound("Представление");
  await prisma.savedView.delete({ where: { id } });
  return { name: view.name };
}