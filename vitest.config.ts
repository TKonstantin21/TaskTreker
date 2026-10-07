import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    // Покрытие меряем по библиотечному слою (SPEC §11: ≥ 80 % для lib/),
    // пороги ниже гоняются при включённом покрытии (npm run test:coverage).
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["src/lib/**"],
      // db.ts — глобальный экземпляр Prisma: его проверяют интеграционные
      // сценарии с живой БД, а не unit-тесты.
      exclude: ["src/lib/db.ts"],
      thresholds: {
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
      },
    },
  },
});