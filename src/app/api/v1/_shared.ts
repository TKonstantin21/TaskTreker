import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import { AppError, toErrorPayload } from "@/lib/errors";
import { zodFields } from "@/lib/validation";
import { getSessionUser } from "@/server/services/auth";

/**
 * API закрыт сессионной cookie (SPEC 6.3, 9): без действующей сессии —
 * 401 UNAUTHORIZED. `/healthz` проверку не вызывает.
 */
export async function requireApiUser() {
  const user = await getSessionUser();
  if (!user) throw new AppError("UNAUTHORIZED", "Требуется вход в систему");
  return user;
}

function isZodError(e: unknown): e is ZodError {
  return (
    typeof e === "object" &&
    e !== null &&
    "issues" in e &&
    Array.isArray((e as { issues: unknown }).issues)
  );
}

/** Превращает ZodError в предметную ошибку 400, а не в 500. */
export function asAppError(e: unknown): unknown {
  if (isZodError(e)) {
    return AppError.validation(e.issues[0]?.message ?? "Некорректные данные", zodFields(e));
  }
  return e;
}

/** Единый обработчик ошибок для всех route handlers (SPEC 6.3). */
export function handleError(e: unknown) {
  const { status, body } = toErrorPayload(asAppError(e));
  if (status >= 500) {
    console.error("[api] внутренняя ошибка", e);
  }
  return NextResponse.json(body, { status });
}

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ data }, init);
}

export function created<T>(data: T) {
  return NextResponse.json({ data }, { status: 201 });
}

/** Значение query-параметра: string | string[] | null | undefined -> string | undefined. */
export function queryValue(
  value: string | string[] | null | undefined,
): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value ?? undefined;
}

/** Разбирает повторяющийся query-параметр: ?status=TODO&status=DONE или ?status=TODO,DONE */
export function queryList(value: string | string[] | null | undefined): string[] | undefined {
  if (value === null || value === undefined) return undefined;
  const raw = Array.isArray(value) ? value : [value];
  const items = raw
    .flatMap((entry) => entry.split(","))
    .map((entry) => entry.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

export function queryInt(value: string | string[] | null | undefined): number | undefined {
  const raw = queryValue(value);
  if (raw === undefined) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Параметры пагинации из query. */
export function pagination(searchParams: URLSearchParams) {
  return {
    limit: queryInt(searchParams.get("limit")) ?? 50,
    cursor: queryValue(searchParams.get("cursor")),
  };
}