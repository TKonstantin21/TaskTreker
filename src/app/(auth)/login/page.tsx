import { redirect } from "next/navigation";
import { getSessionUser, hasAnyUser } from "@/server/services/auth";
import { LoginForm } from "@/components/auth/login-form";

export const metadata = { title: "Вход" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  if (await getSessionUser()) redirect("/dashboard");

  const { next } = await searchParams;
  // Первый запуск: пользователей нет — показываем форму создания аккаунта.
  const needsRegistration = !(await hasAnyUser());

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="text-xl font-semibold tracking-tight">TaskTreker</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {needsRegistration
              ? "Первый запуск — создайте аккаунт владельца"
              : "Войдите, чтобы открыть трекер"}
          </p>
        </div>
        <LoginForm mode={needsRegistration ? "register" : "login"} next={next} />
      </div>
    </main>
  );
}