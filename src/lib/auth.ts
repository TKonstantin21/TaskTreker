import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { hash as argonHash, verify as argonVerify } from "@node-rs/argon2";
import { z } from "zod";
import {
  LOGIN_ATTEMPT_WINDOW_MS,
  MAX_LOGIN_ATTEMPTS,
  MIN_PASSWORD_LENGTH,
  SESSION_COOKIE,
  SESSION_RENEW_THRESHOLD,
  SESSION_TTL_DAYS,
  SESSION_TTL_MS,
} from "@/lib/auth-constants";

export {
  LOGIN_ATTEMPT_WINDOW_MS,
  MAX_LOGIN_ATTEMPTS,
  MIN_PASSWORD_LENGTH,
  SESSION_COOKIE,
  SESSION_TTL_DAYS,
  SESSION_TTL_MS,
};

/** `2` — Argon2id в перечислении Algorithm пакета (const enum недоступен при isolatedModules). */
const ARGON2ID = 2;

/** Параметры argon2id (19 МБ памяти, 2 итерации — рекомендация OWASP). */
const ARGON_OPTIONS = {
  algorithm: ARGON2ID,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return argonHash(password, ARGON_OPTIONS);
}

/** Сверка пароля; любые ошибки формата хэша трактуются как «не совпал». */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argonVerify(hash, password);
  } catch {
    return false;
  }
}

/** Случайный токен сессии: 32 байта энтропии в base64url. */
export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** В БД хранится только хэш токена — утечка базы не даёт войти в систему. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Секрет для подписи cookie. В проде обязан быть задан, иначе приложение
 * не стартует: иначе кто угодно подделает подпись.
 */
function authSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET обязателен в production");
  }
  return "tasktreker-dev-secret";
}

function sign(token: string): string {
  return createHmac("sha256", authSecret()).update(token).digest("base64url");
}

/** Значение cookie: `<токен>.<подпись>`. */
export function sealSessionToken(token: string): string {
  return `${token}.${sign(token)}`;
}

/** Проверяет подпись и возвращает токен; подделанное значение даёт null. */
export function unsealSessionToken(value: string | undefined | null): string | null {
  if (!value) return null;
  const index = value.lastIndexOf(".");
  if (index <= 0) return null;

  const token = value.slice(0, index);
  const signature = value.slice(index + 1);
  const expected = sign(token);

  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return token;
}

export function sessionExpiry(from: Date = new Date()): Date {
  return new Date(from.getTime() + SESSION_TTL_MS);
}

/** Сессию продлеваем, когда истекло больше половины TTL. */
export function shouldRenewSession(expiresAt: Date, now: Date = new Date()): boolean {
  const remaining = expiresAt.getTime() - now.getTime();
  return remaining < SESSION_TTL_MS * SESSION_RENEW_THRESHOLD;
}

export const loginSchema = z.object({
  email: z.string().trim().min(1, "Введите email").email("Некорректный email"),
  password: z.string().min(1, "Введите пароль"),
});

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Введите имя")
    .max(60, "Имя длиннее 60 символов"),
  email: z.string().trim().min(1, "Введите email").email("Некорректный email"),
  password: z
    .string()
    .min(MIN_PASSWORD_LENGTH, `Пароль от ${MIN_PASSWORD_LENGTH} символов`)
    .max(200, "Пароль длиннее 200 символов"),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;

type AttemptBucket = { count: number; firstAt: number };

const attempts = new Map<string, AttemptBucket>();

/** SPEC 10: не больше 5 попыток входа за 10 минут с одного IP. */
export function checkLoginRateLimit(ip: string, now: number = Date.now()): boolean {
  const bucket = attempts.get(ip);
  if (!bucket) return true;
  if (now - bucket.firstAt > LOGIN_ATTEMPT_WINDOW_MS) {
    attempts.delete(ip);
    return true;
  }
  return bucket.count < MAX_LOGIN_ATTEMPTS;
}

export function recordFailedLogin(ip: string, now: number = Date.now()): void {
  const bucket = attempts.get(ip);
  if (!bucket || now - bucket.firstAt > LOGIN_ATTEMPT_WINDOW_MS) {
    attempts.set(ip, { count: 1, firstAt: now });
    return;
  }
  attempts.set(ip, { count: bucket.count + 1, firstAt: bucket.firstAt });
}

export function clearLoginAttempts(ip: string): void {
  attempts.delete(ip);
}

export function remainingLoginAttempts(ip: string, now: number = Date.now()): number {
  const bucket = attempts.get(ip);
  if (!bucket || now - bucket.firstAt > LOGIN_ATTEMPT_WINDOW_MS) return MAX_LOGIN_ATTEMPTS;
  return Math.max(0, MAX_LOGIN_ATTEMPTS - bucket.count);
}

/** Только для тестов: сбрасывает состояние лимитера между кейсами. */
export function resetLoginAttemptsForTests(): void {
  attempts.clear();
}