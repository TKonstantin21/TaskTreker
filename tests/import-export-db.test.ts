import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

import { prisma } from "@/lib/db";
import {
  buildExportFile,
  collectExportIssues,
  importIssues,
} from "@/server/services/import-export";
import { createIssue } from "@/server/services/issues";

/**
 * Приёмка этапа 2 (SPEC 14, пункт 3): «экспорт проекта → импорт в чистую БД
 * даёт идентичный набор задач, включая чек-листы, метки и оценки».
 *
 * Тест трогает реальный SQLite (prisma/dev.db) и сам себя убирает: свой
 * пользователь, свой проект, метки — только созданные им и не привязанные.
 * Без файла базы (например, в чистом CI до migrate) — пропускается.
 */
const dbExists = fs.existsSync(path.join(process.cwd(), "prisma", "dev.db"));

const EMAIL = "import-export@test.local";
const PROJECT_KEY = "IMPT";
const LABEL_NAMES = ["клиент", "frontend"];

describe.skipIf(!dbExists)("Импорт/экспорт: round-trip с живой БД (SPEC 6.6)", () => {
  let projectId = "";
  let preexistingLabelIds: string[] = [];
  let original: Awaited<ReturnType<typeof collectExportIssues>> = [];
  let jsonFile = "";
  let mdFile = "";
  let csvFile = "";

  beforeAll(async () => {
    // Остатки упавшего прогона — вместе с проектом (каскад) и его задачами.
    await prisma.user.deleteMany({ where: { email: EMAIL } });
    preexistingLabelIds = (
      await prisma.label.findMany({ where: { name: { in: LABEL_NAMES } }, select: { id: true } })
    ).map((label) => label.id);

    const user = await prisma.user.create({ data: { email: EMAIL, name: "tester" } });
    const project = await prisma.project.create({
      data: { key: PROJECT_KEY, name: "Импорт", ownerId: user.id },
    });
    projectId = project.id;

    await createIssue({
      title: "Первая задача",
      projectId,
      description: "Описание\nс переносом строки",
      type: "BUG",
      status: "IN_PROGRESS",
      priority: "HIGH",
      labels: LABEL_NAMES,
      estimateMin: 90,
      dueDate: "2026-12-01",
      checklist: [
        { text: "Пункт первый", done: true },
        { text: "Пункт второй", done: false },
      ],
    });
    await createIssue({ title: "Вторая задача", projectId, status: "DONE" });
    await createIssue({ title: "Третья задача", projectId });

    original = await collectExportIssues(projectId);
    jsonFile = (await buildExportFile({ format: "json", projectKey: PROJECT_KEY })).content;
    mdFile = (await buildExportFile({ format: "md", projectKey: PROJECT_KEY })).content;
    csvFile = (await buildExportFile({ format: "csv", projectKey: PROJECT_KEY })).content;

    expect(original).toHaveLength(3);
  });

  afterAll(async () => {
    // Проект уносит задачи каскадом; метки удаляем, только если они появились
    // из-за нашего теста и остались ни с чем не связаны.
    await prisma.user.deleteMany({ where: { email: EMAIL } });
    await prisma.label.deleteMany({
      where: {
        name: { in: LABEL_NAMES },
        id: { notIn: preexistingLabelIds },
        issues: { none: {} },
      },
    });
  });

  it("JSON: экспорт → чистая база → импорт даёт идентичный набор задач", async () => {
    await prisma.issue.deleteMany({ where: { projectId } });

    const report = await importIssues({
      projectKey: PROJECT_KEY,
      format: "json",
      content: jsonFile,
      mode: "skip",
      dryRun: false,
    });

    expect(report.errors).toEqual([]);
    expect(report.created).toBe(3);
    expect(report.skipped).toBe(0);
    // Ключи сохраняются: номера задач свободны, переносим их как есть.
    expect(await collectExportIssues(projectId)).toEqual(original);
  });

  it("Markdown: экспорт → чистая база → импорт даёт идентичный набор задач", async () => {
    await prisma.issue.deleteMany({ where: { projectId } });

    const report = await importIssues({
      projectKey: PROJECT_KEY,
      format: "md",
      content: mdFile,
      mode: "skip",
      dryRun: false,
    });

    expect(report.errors).toEqual([]);
    expect(report.created).toBe(3);
    expect(await collectExportIssues(projectId)).toEqual(original);
  });

  it("CSV: импортируются все колонки SPEC, кроме описания и чек-листа", async () => {
    await prisma.issue.deleteMany({ where: { projectId } });

    const report = await importIssues({
      projectKey: PROJECT_KEY,
      format: "csv",
      content: csvFile,
      mode: "skip",
      dryRun: false,
    });

    expect(report.errors).toEqual([]);
    expect(report.created).toBe(3);
    expect(await collectExportIssues(projectId)).toEqual(
      original.map((issue) => ({ ...issue, description: null, checklist: [] })),
    );
  });

  it("предпросмотр (dryRun) ничего не записывает", async () => {
    const before = await prisma.issue.count({ where: { projectId } });

    const report = await importIssues({
      projectKey: PROJECT_KEY,
      format: "json",
      content: jsonFile,
      mode: "skip",
      dryRun: true,
    });

    expect(report.parsed).toBe(3);
    expect(report.created).toBe(0);
    expect(report.preview).toHaveLength(3);
    expect(await prisma.issue.count({ where: { projectId } })).toBe(before);
  });

  it("повторный импорт в режиме skip не создаёт дубликатов", async () => {
    const before = await prisma.issue.count({ where: { projectId } });

    const report = await importIssues({
      projectKey: PROJECT_KEY,
      format: "json",
      content: jsonFile,
      mode: "skip",
      dryRun: false,
    });

    expect(report.created).toBe(0);
    expect(report.skipped).toBe(3);
    expect(await prisma.issue.count({ where: { projectId } })).toBe(before);
  });

  it("режим duplicate создаёт копии с новыми ключами", async () => {
    const report = await importIssues({
      projectKey: PROJECT_KEY,
      format: "json",
      content: jsonFile,
      mode: "duplicate",
      dryRun: false,
    });

    expect(report.errors).toEqual([]);
    expect(report.created).toBe(3);

    const keys = (await prisma.issue.findMany({ where: { projectId }, select: { key: true } })).map(
      (issue) => issue.key,
    );
    // Исходные IMPT-1..3 уже заняты — копии получают следующие номера.
    expect(keys).toHaveLength(6);
    expect(keys).toContain(`${PROJECT_KEY}-4`);
  });

  it("лимит 500 задач за один импорт (SPEC 6.6)", async () => {
    const many = JSON.stringify(
      Array.from({ length: 501 }, (_, index) => ({ title: `Задача ${index + 1}` })),
    );

    await expect(
      importIssues({
        projectKey: PROJECT_KEY,
        format: "json",
        content: many,
        mode: "skip",
        dryRun: true,
      }),
    ).rejects.toThrow(/не более 500/);
  });
});
