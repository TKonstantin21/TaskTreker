import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth-constants";

/**
 * Первый рубеж защиты (SPEC 7.1.1): без cookie сессии приватные страницы
 * уходят на `/login?next=...`. Настоящая проверка подписи и срока сессии
 * происходит на сервере в `(app)/layout.tsx` — здесь только быстрый фильтр.
 */
const PUBLIC_PATHS = new Set(["/login"]);

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();

  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  if (hasSession) return NextResponse.next();

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    // Всё, кроме статики, API v1 (у него свои 401), служебных файлов Next.js
    // и самого service worker: он должен обновляться, даже когда cookie нет,
    // иначе браузер получает HTML логина вместо скрипта и бросает регистрацию.
    "/((?!api|_next/static|_next/image|favicon.ico|sw\\.js$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|bmp|txt|xml|webmanifest)$).*)",
  ],
};