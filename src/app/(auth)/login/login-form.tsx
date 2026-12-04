"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff, KeyRound, User } from "lucide-react";
import { login } from "@/app/actions/auth";
import { ActionForm, FormMessage, SubmitButton, controlClass, useFormCtx } from "@/components/ui/form";

function Fields() {
  const { state } = useFormCtx();
  const [show, setShow] = useState(false);
  const userErr = state.errors?.username?.[0];
  const passErr = state.errors?.password?.[0];
  return (
    <div className="space-y-4">
      <FormMessage />
      <div>
        <label htmlFor="username" className="mb-1.5 block text-[13px] font-semibold text-ink-700">
          Username
        </label>
        <div className="relative">
          <User className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
          <input
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            defaultValue={state.values?.username}
            aria-invalid={!!userErr}
            className={controlClass(!!userErr, "h-11 pl-10")}
            placeholder="e.g. priya.m"
          />
        </div>
        {userErr && <p className="mt-1.5 text-xs font-medium text-rose-600">{userErr}</p>}
      </div>
      <div>
        <label htmlFor="password" className="mb-1.5 block text-[13px] font-semibold text-ink-700">
          Password
        </label>
        <div className="relative">
          <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
          <input
            id="password"
            name="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            aria-invalid={!!passErr}
            className={controlClass(!!passErr, "h-11 pr-11 pl-10")}
            placeholder="••••••••"
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 hover:text-ink-700"
            aria-label={show ? "Hide password" : "Show password"}
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
        {passErr && <p className="mt-1.5 text-xs font-medium text-rose-600">{passErr}</p>}
      </div>
      <SubmitButton size="lg" className="group w-full" pendingLabel="Signing in…">
        Sign in
        <ArrowRight className="transition-transform group-hover:translate-x-1" />
      </SubmitButton>
    </div>
  );
}

export function LoginForm() {
  const from = useSearchParams().get("from") ?? "";
  return (
    <ActionForm action={login} toastSuccess={false}>
      <input type="hidden" name="from" value={from} />
      <Fields />
    </ActionForm>
  );
}
