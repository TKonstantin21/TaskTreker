import { beforeEach, describe, expect, it } from "vitest";
import {
  LOGIN_ATTEMPT_WINDOW_MS,
  MAX_LOGIN_ATTEMPTS,
  MIN_PASSWORD_LENGTH,
  checkLoginRateLimit,
  clearLoginAttempts,
  generateSessionToken,
  hashPassword,
  hashToken,
  loginSchema,
  recordFailedLogin,
  registerSchema,
  remainingLoginAttempts,
  resetLoginAttemptsForTests,
  sealSessionToken,
  sessionExpiry,
  shouldRenewSession,
  unsealSessionToken,
  verifyPassword,
} from "@/lib/auth";

describe("пароли (argon2id)", () => {
  it("проверяет верный пароль и отклоняет неверный", async () => {
    const hash = await hashPassword("очень-длинный-пароль");
    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(hash, "очень-длинный-пароль")).toBe(true);
    expect(await verifyPassword(hash, "другой-пароль")).toBe(false);
  });

  it("не падает на испорченном хэше", async () => {
    expect(await verifyPassword("не-хэш", "любой")).toBe(false);
  });

  it("требует пароль от 12 символов при регистрации", () => {
    expect(registerSchema.safeParse({ name: "Me", email: "me@example.com", password: "короткий" }).success).toBe(
      false,
    );
    expect(
      registerSchema.safeParse({
        name: "Me",
        email: "me@example.com",
        password: "длинный-пароль-12",
      }).success,
    ).toBe(true);
    expect(MIN_PASSWORD_LENGTH).toBe(12);
  });
});

describe("токены сессии", () => {
  it("генерирует уникальные токены", () => {
    const tokens = new Set(Array.from({ length: 50 }, () => generateSessionToken()));
    expect(tokens.size).toBe(50);
  });

  it("подписывает значение cookie и проверяет подпись", () => {
    const token = generateSessionToken();
    const sealed = sealSessionToken(token);
    expect(sealed).toContain(".");
    expect(unsealSessionToken(sealed)).toBe(token);
  });

  it("отклоняет подделанную подпись и мусор", () => {
    const token = generateSessionToken();
    const sealed = sealSessionToken(token);
    const [raw, signature] = sealed.split(".");

    expect(unsealSessionToken(`${raw}.wrong`)).toBeNull();
    expect(unsealSessionToken(`${token}x.${signature}`)).toBeNull();
    expect(unsealSessionToken("нет-точки")).toBeNull();
    expect(unsealSessionToken("")).toBeNull();
    expect(unsealSessionToken(undefined)).toBeNull();
  });

  it("хранит в БД только хэш токена", () => {
    const token = generateSessionToken();
    const hash = hashToken(token);
    expect(hash).not.toContain(token);
    expect(hashToken(token)).toBe(hash);
    expect(hash).toHaveLength(64);
  });
});

describe("срок жизни сессии", () => {
  it("продлевает сессию, когда истекла больше половины TTL", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    expect(shouldRenewSession(new Date(now.getTime() + 1000), now)).toBe(true);
    expect(shouldRenewSession(new Date(now.getTime() + 40 * 24 * 3600 * 1000), now)).toBe(false);
  });

  it("даёт TTL 30 дней", () => {
    const now = new Date("2026-01-01T00:00:00Z");
    const expiry = sessionExpiry(now);
    expect(Math.round((expiry.getTime() - now.getTime()) / (24 * 3600 * 1000))).toBe(30);
  });
});

describe("лимит попыток входа", () => {
  beforeEach(() => {
    resetLoginAttemptsForTests();
  });

  it("разрешает 5 попыток, затем блокирует", () => {
    const ip = "10.0.0.1";
    for (let i = 0; i < MAX_LOGIN_ATTEMPTS; i++) {
      expect(checkLoginRateLimit(ip)).toBe(true);
      recordFailedLogin(ip);
    }
    expect(checkLoginRateLimit(ip)).toBe(false);
    expect(remainingLoginAttempts(ip)).toBe(0);
  });

  it("сбрасывает окно через 10 минут", () => {
    const ip = "10.0.0.2";
    const start = 1_000_000;
    for (let i = 0; i < MAX_LOGIN_ATTEMPTS; i++) recordFailedLogin(ip, start);
    expect(checkLoginRateLimit(ip, start + 1000)).toBe(false);
    expect(checkLoginRateLimit(ip, start + LOGIN_ATTEMPT_WINDOW_MS + 1)).toBe(true);
  });

  it("успешный вход обнуляет счётчик", () => {
    const ip = "10.0.0.3";
    recordFailedLogin(ip);
    clearLoginAttempts(ip);
    expect(remainingLoginAttempts(ip)).toBe(MAX_LOGIN_ATTEMPTS);
  });
});

describe("валидация форм входа", () => {
  it("требует корректный email", () => {
    expect(loginSchema.safeParse({ email: "не-email", password: "x" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "me@example.com", password: "x" }).success).toBe(true);
  });
});