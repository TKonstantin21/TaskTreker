import { prisma } from "@/lib/db";
import type { ThemeMode } from "@/lib/theme-bootstrap";

/**
 * Тема для корневого layout: работает и без сессии (страница входа),
 * поэтому читаем настройку первого пользователя напрямую.
 */
export async function readThemePreference(): Promise<ThemeMode> {
  const settings = await prisma.settings.findFirst({
    orderBy: { createdAt: "asc" },
    select: { theme: true },
  });
  return settings?.theme === "light" || settings?.theme === "dark" ? settings.theme : "system";
}