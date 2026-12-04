"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { login } from "@/actions/auth";
import { Alert, Field, inputStyles } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export function LoginForm() {
  const [state, formAction] = useActionState(login, undefined);
  const from = useSearchParams().get("from") ?? "";

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state?.message && <Alert>{state.message}</Alert>}
      <input type="hidden" name="from" value={from} />

      <Field label="Email" htmlFor="email" error={state?.errors?.email}>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state?.values?.email}
          aria-invalid={!!state?.errors?.email}
          aria-describedby={state?.errors?.email ? "email-error" : undefined}
          className={inputStyles}
          placeholder="you@company.com"
        />
      </Field>

      <Field label="Password" htmlFor="password" error={state?.errors?.password}>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={!!state?.errors?.password}
          aria-describedby={state?.errors?.password ? "password-error" : undefined}
          className={inputStyles}
        />
      </Field>

      <SubmitButton pendingText="Signing in..." className="w-full">
        Sign in
      </SubmitButton>
    </form>
  );
}
