/**
 * Резервное копирование SQLite-базы (расписание см. docs/DEPLOY.md).
 *
 * Запуск: `npm run db:backup` (от корня репозитория; путь к базе берётся из DATABASE_URL).
 *
 * Что делает:
 *  1. `PRAGMA wal_checkpoint(TRUNCATE)` — дописывает WAL-журнал в основной файл базы;
 *  2. копирует файл базы в `backups/tasktreker-<UTC-время>.db`;
 *  3. если WAL всё ещё непустой (чекпоинт не удался из-за занятости), копирует его
 *     рядом как `tasktreker-<время>.db-wal` — восстановление забирает оба файла;
 *  4. оставляет `BACKUP_KEEP` последних копий (по умолчанию 30), старые удаляет.
 *
 * Восстановление: остановить приложение, заменить файл базы копией (и `-wal`,
 * если он есть), запустить `npm run db:deploy` — подробности в docs/DEPLOY.md.
 */
import { copyFile, mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";

import { prisma } from "../src/lib/db";

const KEEP = Math.max(1, Number(process.env.BACKUP_KEEP ?? 30));

/** Путь к файлу SQLite: `file:./dev.db` (относительно каталога схемы `prisma/`) либо абсолютный. */
function resolveDbPath(): string {
  const url = process.env.DATABASE_URL ?? "file:./dev.db";
  const raw = url.startsWith("file:") ? url.slice("file:".length) : url;
  if (path.isAbsolute(raw)) return raw;
  return path.resolve(process.cwd(), "prisma", raw);
}

/** Имя копии сортируется лексикографически в хронологическом порядке (UTC, секунды). */
function backupName(date: Date): string {
  const stamp = date.toISOString().replace(/[:]/g, "-").slice(0, 19);
  return `tasktreker-${stamp}.db`;
}

async function checkpoint(): Promise<boolean> {
  try {
    await prisma.$executeRawUnsafe("PRAGMA wal_checkpoint(TRUNCATE)");
    return true;
  } catch (e) {
    console.warn("[backup] чекпоинт WAL не удался, копируем как есть:", (e as Error).message);
    return false;
  }
}

async function prune(dir: string): Promise<number> {
  const files = (await readdir(dir)).filter((f) => /^tasktreker-.*\.db$/.test(f)).sort().reverse();
  const stale = files.slice(KEEP);
  await Promise.all(stale.map((f) => rm(path.join(dir, f), { force: true })));
  return files.length - stale.length;
}

async function main() {
  const db = resolveDbPath();
  try {
    await stat(db);
  } catch {
    console.error(`[backup] файл базы не найден: ${db} (DATABASE_URL=${process.env.DATABASE_URL})`);
    process.exitCode = 1;
    return;
  }

  const walOk = await checkpoint();

  const dir = path.resolve(process.cwd(), "backups");
  await mkdir(dir, { recursive: true });

  const target = path.join(dir, backupName(new Date()));
  await copyFile(db, target);
  const { size } = await stat(target);

  // Непустой WAL означает, что в копии могут не быть последние транзакции —
  // сохраняем журнал рядом, чтобы восстановление было полным.
  const wal = `${db}-wal`;
  let walSize = 0;
  if (!walOk) {
    try {
      walSize = (await stat(wal)).size;
      if (walSize > 0) await copyFile(wal, `${target}-wal`);
    } catch {
      /* WAL отсутствует — не страшно */
    }
  }

  const kept = await prune(dir);
  console.log(`[backup] ${target} (${(size / 1024).toFixed(1)} КБ)`);
  if (walSize > 0) console.log(`[backup]   + журнал WAL (${(walSize / 1024).toFixed(1)} КБ)`);
  console.log(`[backup] копий в каталоге backups/: ${kept} (храним ${KEEP})`);
}

void main()
  .catch((e) => {
    console.error("[backup] ошибка:", e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
