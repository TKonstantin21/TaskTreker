import { prisma } from "@/lib/db";

export async function listActivity(issueId: string) {
  return prisma.activity.findMany({
    where: { issueId },
    orderBy: { createdAt: "desc" },
  });
}

/** Логирует изменение поля задачи (append-only). */
export async function logActivity(params: {
  issueId: string;
  actor?: string;
  field: string;
  fromValue?: string | null;
  toValue?: string | null;
  meta?: Record<string, unknown> | null;
}) {
  const { issueId, actor = "me", field, fromValue = null, toValue = null, meta = null } = params;
  return prisma.activity.create({
    data: {
      issueId,
      actor,
      field,
      fromValue,
      toValue,
      meta: meta ? JSON.stringify(meta) : null,
    },
  });
}