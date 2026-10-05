import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  SESSION_COOKIE,
  SESSION_TTL_MS,
  checkLoginRateLimit,
  clearLoginAttempts,
  generateSessionToken,
  hashPassword,
  hashToken,
  loginSchema,
  recordFailedLogin,
  registerSchema,
  sealSessionToken,
  sessionExpiry,
  shouldRenewSession,
  unsealSessionToken,
  verifyPassword,
  type LoginInput,
  type RegisterInput,
} from "@/lib/auth";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
};

/** Нужна ли форма «Создать аккаунт» (первый запуск, SPEC 7.1.1). */
export async function hasAnyUser(): Promise<boolean> {
  return (await prisma.user.count()) > 0;
}

async function clientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return h.get("x-real-ip") ?? "local";
}

/** SPEC 10: ротация id сессии — старая сессия удаляется при повторном входе. */
async function issueSession(userId: string, ip: string): Promise<string> {
  const h = await headers();
  const token = generateSessionToken();

  await prisma.session.deleteMany({ where: { userId } });
  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt: sessionExpiry(),
      userAgent: h.get("user-agent"),
      ip,
    },
  });

  const store = await cookies();
  store.set(SESSION_COOKIE, sealSessionToken(token), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });

  return token;
}

export async function registerFirstUser(input: RegisterInput): Promise<AuthUser> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    throw AppError.validation(
      parsed.error.issues[0]?.message ?? "Некорректные данные",
      Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message])),
    );
  }

  const email = parsed.data.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    throw AppError.conflict("Аккаунт с таким email уже существует");
  }

  const user = await prisma.user.create({
    data: { email, name: parsed.data.name, passwordHash: await hashPassword(parsed.data.password) },
    select: { id: true, email: true, name: true },
  });
  await prisma.settings.create({ data: { userId: user.id } }).catch(() => undefined);

  await issueSession(user.id, await clientIp());
  return user;
}

export async function login(input: LoginInput, ip?: string): Promise<AuthUser> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    throw AppError.validation(
      parsed.error.issues[0]?.message ?? "Некорректные данные",
      Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message])),
    );
  }

  const client = ip ?? (await clientIp());
  if (!checkLoginRateLimit(client)) {
    throw new AppError("RATE_LIMITED", "Слишком много попыток входа. Попробуйте через 10 минут");
  }

  const email = parsed.data.email.toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, name: true, passwordHash: true },
  });

  // Одинаковый ответ для «нет пользователя» и «неверный пароль» — без утечки перебора.
  const ok =
    user?.passwordHash != null && (await verifyPassword(user.passwordHash, parsed.data.password));
  if (!user || !ok) {
    recordFailedLogin(client);
    throw AppError.validation("Неверный email или пароль", {
      password: "Неверный email или пароль",
    });
  }

  clearLoginAttempts(client);
  await issueSession(user.id, client);
  return { id: user.id, email: user.email, name: user.name };
}

export async function logout(): Promise<void> {
  const store = await cookies();
  const token = unsealSessionToken(store.get(SESSION_COOKIE)?.value);
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  store.delete(SESSION_COOKIE);
}

/** Текущий пользователь по сессии или null. Сессия продлевается по активности. */
export async function getSessionUser(): Promise<AuthUser | null> {
  const store = await cookies();
  const token = unsealSessionToken(store.get(SESSION_COOKIE)?.value);
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, email: true, name: true } } },
  });
  if (!session) return null;

  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    store.delete(SESSION_COOKIE);
    return null;
  }

  if (shouldRenewSession(session.expiresAt)) {
    const expiresAt = sessionExpiry();
    await prisma.session.update({ where: { id: session.id }, data: { expiresAt } });
    store.set(SESSION_COOKIE, sealSessionToken(token), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
    });
  }

  return session.user;
}

export async function changePassword(userId: string, currentPassword: string, nextPassword: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user?.passwordHash || !(await verifyPassword(user.passwordHash, currentPassword))) {
    throw AppError.validation("Текущий пароль неверный", {
      currentPassword: "Текущий пароль неверный",
    });
  }
  if (nextPassword.length < 12) {
    throw AppError.validation("Пароль от 12 символов", { nextPassword: "Пароль от 12 символов" });
  }

  const hash = await hashPassword(nextPassword);
  // Смена пароля обрывает все сессии пользователя, включая текущую:
  // после смены нужно войти заново.
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash: hash } }),
    prisma.session.deleteMany({ where: { userId } }),
  ]);
}