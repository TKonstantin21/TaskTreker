"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth-constants";
import { actionChangePassword, type AuthFormState } from "@/app/actions/auth";

const INITIAL: AuthFormState = { error: null, fields: {} };

/** Смена пароля в настройках (SPEC 7.1.8). После смены нужен повторный вход. */
export function ChangePasswordForm() {
  const [state, formAction, pending] = React.useActionState(actionChangePassword, INITIAL);

  return (
    <form action={formAction} className="flex flex-col gap-3 p-4">
      <Field label="Текущий пароль" htmlFor="currentPassword" required error={state.fields.currentPassword}>
        <Input
          id="currentPassword"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
        />
      </Field>

      <Field
        label="Новый пароль"
        htmlFor="nextPassword"
        required
        error={state.fields.nextPassword}
        hint={`Минимум ${MIN_PASSWORD_LENGTH} символов`}
      >
        <Input
          id="nextPassword"
          name="nextPassword"
          type="password"
          autoComplete="new-password"
          required
        />
      </Field>

      {state.error ? (
        <p role="alert" className="rounded-md bg-danger/10 px-2.5 py-2 text-xs text-danger">
          {state.error}
        </p>
      ) : null}

      <div>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Меняем…" : "Сменить пароль"}
        </Button>
      </div>
    </form>
  );
}