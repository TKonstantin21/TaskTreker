import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getSessionUser, type AuthUser } from "@/server/services/auth";

export type CurrentUser = AuthUser;

/**
 * Пользователь текущего запроса по сессии.
 *
 * Приложение закрыто: страницы вызываются под `(app)/layout.tsx`, который
 * требует сессию, поэтому здесь отсутствие сессии — ошибка программиста.
 */
export async function getCurrentUser(): Promise<CurrentUser> {
  const user = await getSessionUser();
  if (!user) throw new AppError("UNAUTHORIZED", "Требуется вход в систему");
  return user;
}

/** Для API: возвращает пользователя или null. */
export async function tryGetCurrentUser(): Promise<CurrentUser | null> {
  return getSessionUser();
}

/** Страница без сессии → редирект на `/login` с возвратом обратно. */
export async function requireUser(path = "/dashboard"): Promise<CurrentUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(path)}`);
  return user;
}

/** Настройки пользователя, создаются по умолчанию при первом обращении. */
export async function getSettings() {
  const user = await getCurrentUser();
  const existing = await prisma.settings.findUnique({ where: { userId: user.id } });
  if (existing) return existing;
  return prisma.settings.create({ data: { userId: user.id } });
}

export async function updateSettings(patch: {
  theme?: "system" | "light" | "dark";
  compactCards?: boolean;
  boardSort?: string;
  defaultProjectId?: string | null;
}) {
  const settings = await getSettings();
  return prisma.settings.update({ where: { id: settings.id }, data: patch });
}