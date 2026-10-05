import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prisma.project.count();
    return Response.json({
      status: "ok",
      service: "tasktreker",
      apiVersion: "v1",
      stage: "A",
      time: new Date().toISOString(),
    });
  } catch {
    return Response.json(
      { status: "error", service: "tasktreker", message: "База данных недоступна" },
      { status: 503 },
    );
  }
}