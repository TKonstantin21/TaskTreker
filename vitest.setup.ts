import path from "node:path";

import "@testing-library/jest-dom/vitest";

// Интеграционные тесты (round-trip импорта/экспорта) ходят в SQLite напрямую,
// без Next и prisma.config.ts. Путь к базе задаём абсолютным, чтобы Prisma
// разрешил его одинаково в dev и в CI. В CI DATABASE_URL приходит из workflow.
process.env.DATABASE_URL ??= `file:${path.join(process.cwd(), "prisma", "dev.db")}`;
