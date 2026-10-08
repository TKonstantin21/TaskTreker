import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { prisma } from "@/lib/db";
import { createIssue } from "@/server/services/issues";
import { addLink } from "@/server/services/links";

/**
 * Критерий приёмки этапа 2, №4: «Попытка создать цикл блокировок возвращает
 * 422 и не создаёт связь» (SPEC 7.2.3). Проверяется на живой БД; без файла
 * базы тест пропускается.
 */
const dbExists = fs.existsSync(path.join(process.cwd(), "prisma", "dev.db"));

const EMAIL = "links-cycle@test.local";

describe.skipIf(!dbExists)("Связи: цикл блокировок → 422 (SPEC 7.2.3)", () => {
  let issueAId = "";
  let issueAKey = "";
  let issueBId = "";
  let issueBKey = "";

  beforeAll(async () => {
    // Остатки упавшего прогона уносим вместе с проектом (каскад).
    await prisma.user.deleteMany({ where: { email: EMAIL } });
    const user = await prisma.user.create({ data: { email: EMAIL, name: "tester" } });
    const project = await prisma.project.create({
      data: { key: "CYCL", name: "Циклы", ownerId: user.id },
    });

    const a = await createIssue({ title: "A: блокирует", projectId: project.id });
    const b = await createIssue({ title: "B: блокируется", projectId: project.id });
    issueAId = a.id;
    issueAKey = a.key;
    issueBId = b.id;
    issueBKey = b.key;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: EMAIL } });
  });

  it("прямое ребро A блокирует B создаётся", async () => {
    const link = await addLink(issueAId, { toKey: issueBKey, type: "BLOCKS" });
    expect(link.toId).toBe(issueBId);
  });

  it("обратное ребро B блокирует A отклоняется с 422 и не сохраняется", async () => {
    await expect(addLink(issueBId, { toKey: issueAKey, type: "BLOCKS" })).rejects.toMatchObject({
      code: "INVALID_TRANSITION",
      status: 422,
    });

    const backLinks = await prisma.issueLink.count({
      where: { fromId: issueBId, toId: issueAId },
    });
    expect(backLinks).toBe(0);
  });

  it("BLOCKED_BY, замыкающий цикл, тоже отклоняется", async () => {
    await expect(
      addLink(issueAId, { toKey: issueBKey, type: "BLOCKED_BY" }),
    ).rejects.toMatchObject({ status: 422 });
  });

  it("дружеские связи в обе стороны разрешены", async () => {
    const link = await addLink(issueBId, { toKey: issueAKey, type: "RELATES_TO" });
    expect(link.type).toBe("RELATES_TO");
  });
});
