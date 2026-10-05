"use client";

import * as React from "react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth-constants";
import { actionLoginForm, actionRegisterForm, type AuthFormState } from "@/app/actions/auth";

const INITIAL: AuthFormState = { error: null, fields: {} };

type FieldsProps = {
  state: AuthFormState;
  isRegister: boolean;
  next?: string;
  pending: boolean;
};

/** Поля формы: общие для входа и первого запуска. */
function AuthFields({ state, isRegister, next, pending }: FieldsProps) {
  return (
    <>
      <input type="hidden" name="next" value={next ?? ""} />

      {isRegister ? (
        <Field label="Имя" htmlFor="name" required error={state.fields.name}>
          <Input id="name" name="name" autoComplete="name" required maxLength={60} />
        </Field>
      ) : null}

      <Field label="Email" htmlFor="email" required error={state.fields.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </Field>

      <Field
        label="Пароль"
        htmlFor="password"
        required
        error={state.fields.password}
        hint={isRegister ? `Минимум ${MIN_PASSWORD_LENGTH} символов` : undefined}
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={isRegister ? "new-password" : "current-password"}
          required
        />
      </Field>

      {state.error ? (
        <p role="alert" className="rounded-md bg-danger/10 px-2.5 py-2 text-xs text-danger">
          {state.error}
        </p>
      ) : null}

      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Проверяем…" : isRegister ? "Создать аккаунт" : "Войти"}
      </Button>
    </>
  );
}

/**
 * Экшены-серверные функции подставляются статически: только так Next.js
 * включает прогрессивное улучшение, и форма работает без JavaScript.
 */
function LoginView({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState(actionLoginForm, INITIAL);
  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-lg border border-border bg-surface-2 p-4">
      <AuthFields state={state} isRegister={false} next={next} pending={pending} />
    </form>
  );
}

function RegisterView({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState(actionRegisterForm, INITIAL);
  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-lg border border-border bg-surface-2 p-4">
      <AuthFields state={state} isRegister next={next} pending={pending} />
    </form>
  );
}

/** Форма входа и первый запуск «Создать аккаунт» (SPEC 7.1.1). */
export function LoginForm({ mode, next }: { mode: "login" | "register"; next?: string }) {
  return mode === "register" ? <RegisterView next={next} /> : <LoginView next={next} />;
}