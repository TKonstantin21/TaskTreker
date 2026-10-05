"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AppError } from "@/lib/errors";
import * as authService from "@/server/services/auth";
import { getCurrentUser } from "@/server/services/current-user";

/** Состояние формы входа: ошибка и ошибки по полям. */
export type AuthFormState = {
  error: string | null;
  fields: Record<string, string>;
};

function safeNext(next: string | undefined): string {
  if (!next) return "/dashboard";
  if (!next.startsWith("/")) return "/dashboard";
  if (next.startsWith("//")) return "/dashboard";
  if (next.startsWith("/login")) return "/dashboard";
  return next;
}

function toState(e: unknown): AuthFormState {
  if (e instanceof AppError) {
    return { error: e.message, fields: e.fields ?? {} };
  }
  console.error("[auth] непредвиденная ошибка", e);
  return { error: "Внутренняя ошибка сервера", fields: {} };
}

/**
 * Экшен формы входа. Принимается напрямую в `useActionState`, поэтому Next.js
 * даёт прогрессивное улучшение: форма работает и без JavaScript.
 */
export async function actionLoginForm(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const next = String(formData.get("next") ?? "");

  try {
    await authService.login({
      email: String(formData.get("email") ?? ""),
      password: String(formData.get("password") ?? ""),
    });
  } catch (e) {
    return toState(e);
  }

  redirect(safeNext(next));
}

/** Экшен формы первого запуска: создаёт аккаунт владельца. */
export async function actionRegisterForm(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const next = String(formData.get("next") ?? "");

  try {
    await authService.registerFirstUser({
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      password: String(formData.get("password") ?? ""),
    });
  } catch (e) {
    return toState(e);
  }

  redirect(safeNext(next));
}

export async function actionLogout(): Promise<void> {
  await authService.logout();
  revalidatePath("/", "layout");
  redirect("/login");
}

/** Смена пароля: после неё все сессии обрываются, нужен повторный вход. */
export async function actionChangePassword(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  try {
    const user = await getCurrentUser();
    await authService.changePassword(
      user.id,
      String(formData.get("currentPassword") ?? ""),
      String(formData.get("nextPassword") ?? ""),
    );
  } catch (e) {
    return toState(e);
  }

  await authService.logout();
  redirect("/login");
}