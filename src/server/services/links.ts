import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { wouldCreateBlockCycle } from "@/lib/links";
import { linkSchema, type LinkInput } from "@/lib/validation";
import { getIssueDtoByKey } from "@/server/services/issues";

export async function listLinks(issueId: string) {
  const [from, to] = await prisma.$transaction([
    prisma.issueLink.findMany({ where: { fromId: issueId }, include: { to: { select: { key: true, title: true, status: true } } } }),
    prisma.issueLink.findMany({ where: { toId: issueId }, include: { from: { select: { key: true, title: true, status: true } } } }),
  ]);
  return { linksFrom: from, linksTo: to };
}

export async function addLink(fromId: string, input: LinkInput) {
  const parsed = linkSchema.safeParse(input);
  if (!parsed.success) {
    throw AppError.validation(parsed.error.issues[0]?.message ?? "Некорректная связь");
  }
  const to = await getIssueDtoByKey(parsed.data.toKey);
  if (to.id === fromId) {
    throw AppError.validation("Нельзя связать задачу саму с собой");
  }

  // Цикл блокировок (SPEC 7.2.3, критерий приёмки этапа 2 №4): 422 и без записи.
  const blocking = await prisma.issueLink.findMany({
    where: { type: { in: ["BLOCKS", "BLOCKED_BY"] } },
    select: { fromId: true, toId: true, type: true },
  });
  if (wouldCreateBlockCycle(blocking, { fromId, toId: to.id, type: parsed.data.type })) {
    throw new AppError(
      "INVALID_TRANSITION",
      "Такая связь создаст цикл блокировок — задачи зависли бы друг от друга",
    );
  }

  return prisma.issueLink.upsert({
    where: { fromId_toId_type: { fromId, toId: to.id, type: parsed.data.type } },
    update: {},
    create: { fromId, toId: to.id, type: parsed.data.type },
  });
}

export async function deleteLink(linkId: string) {
  return prisma.issueLink.delete({ where: { id: linkId } });
}
