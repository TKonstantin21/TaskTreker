import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { commentSchema, type CommentInput } from "@/lib/validation";

export async function listComments(issueId: string) {
  return prisma.comment.findMany({
    where: { issueId },
    orderBy: { createdAt: "asc" },
  });
}

export async function addComment(issueId: string, input: CommentInput, author = "me") {
  const parsed = commentSchema.safeParse(input);
  if (!parsed.success) {
    throw AppError.validation(
      parsed.error.issues[0]?.message ?? "Некорректный комментарий",
    );
  }
  const body = parsed.data.body;
  await prisma.activity.create({
    data: {
      issueId,
      actor: author,
      field: "comment",
      fromValue: null,
      toValue: body.slice(0, 200),
      meta: JSON.stringify({ action: "added" }),
    },
  });
  return prisma.comment.create({
    data: { issueId, author, body },
  });
}

export async function deleteComment(commentId: string) {
  return prisma.comment.delete({ where: { id: commentId } });
}