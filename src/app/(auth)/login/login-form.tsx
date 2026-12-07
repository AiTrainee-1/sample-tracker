"use client";

import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff, LockKeyhole, UserRound, type LucideIcon } from "lucide-react";
import { login } from "@/app/actions/auth";
import { BusyDot } from "@/components/ui/busy";
import { ActionForm, FormMessage, useFormCtx } from "@/components/ui/form";
import { cn } from "@/lib/format";

/** Label on top, then a boxed input with its icon inside. */
function Field({ id, label, icon: Icon, error, children }: { id: string; label: string; icon: LucideIcon; error?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-[13px] font-semibold text-[#3b2f4a]">
        {label}
      </label>
      <div className="group relative">
        <Icon
          className={cn(
            "pointer-events-none absolute top-1/2 left-4 z-[1] size-[18px] -translate-y-1/2 transition-colors",
            error ? "text-rose-400" : "text-[#a59bb0] group-focus-within:text-[#7b3f73]",
          )}
          aria-hidden
        />
        {children}
      </div>
      {error && (
        <p id={`${id}-error`} className="animate-fade-in mt-1.5 text-xs font-medium text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Boxed input. The autofill rules keep Chrome from painting its own blue box and system font over the field
 * when it fills in a saved username and password.
 */
const inputClass = (invalid: boolean, extra?: string) =>
  cn(
    "block h-[52px] w-full rounded-2xl border bg-white pl-12 font-sans text-[15px] font-medium text-[#22182f] shadow-[0_1px_2px_rgb(42_31_61/0.05)] transition-[border-color,box-shadow] duration-200",
    "placeholder:font-normal placeholder:text-[#b3aabb] focus:outline-none",
    "autofill:shadow-[inset_0_0_0_1000px_#fff] autofill:[-webkit-text-fill-color:#22182f]",
    invalid
      ? "border-rose-300 focus:border-rose-400 focus:ring-4 focus:ring-rose-100"
      : "border-[#e6dfea] hover:border-[#d4c8db] focus:border-[#8f4c87] focus:ring-4 focus:ring-[#8f4c87]/12",
    extra,
  );

function SignInButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="shine group relative flex h-[54px] w-full items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-r from-[#8f4c87] to-[#5b2c5a] px-14 text-[15.5px] font-bold text-white shadow-[0_18px_34px_-16px_rgb(91_44_90/0.85)] transition duration-200 outline-none hover:-translate-y-px hover:shadow-[0_22px_40px_-16px_rgb(91_44_90/0.95)] focus-visible:ring-4 focus-visible:ring-[#8f4c87]/30 active:translate-y-0 disabled:cursor-wait disabled:hover:translate-y-0"
    >
      <span
        aria-hidden
        className="absolute inset-0 bg-gradient-to-r from-[#b0577a] to-[#ef8a76] opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-disabled:opacity-0"
      />
      <span className="relative" aria-live="polite">
        {pending ? "Signing in…" : "Sign in"}
      </span>
      <span className="absolute top-1/2 right-2 grid size-10 -translate-y-1/2 place-items-center rounded-xl bg-white/15 ring-1 ring-white/20">
        {pending ? <BusyDot eta={2} className="size-7" /> : <ArrowRight className="size-[18px] transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden />}
      </span>
    </button>
  );
}

function Fields() {
  const { state } = useFormCtx();
  const [show, setShow] = useState(false);
  const userErr = state.errors?.username?.[0];
  const passErr = state.errors?.password?.[0];
  return (
    <div className="space-y-5">
      <FormMessage />
      <Field id="username" label="Username" icon={UserRound} error={userErr}>
        <input
          id="username"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          defaultValue={state.values?.username}
          aria-invalid={!!userErr}
          aria-describedby={userErr ? "username-error" : undefined}
          className={inputClass(!!userErr, "pr-4")}
          placeholder="Your username"
        />
      </Field>
      <Field id="password" label="Password" icon={LockKeyhole} error={passErr}>
        <input
          id="password"
          name="password"
          type={show ? "text" : "password"}
          autoComplete="current-password"
          aria-invalid={!!passErr}
          aria-describedby={passErr ? "password-error" : undefined}
          className={inputClass(!!passErr, "pr-12")}
          placeholder="Your password"
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-xl text-[#a59bb0] transition-colors hover:bg-[#8f4c87]/10 hover:text-[#7b3f73]"
          aria-label={show ? "Hide password" : "Show password"}
        >
          {show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
        </button>
      </Field>

      <div className="pt-3">
        <SignInButton />
      </div>
    </div>
  );
}

export function LoginForm() {
  const from = useSearchParams().get("from") ?? "";
  return (
    <ActionForm action={login} toastSuccess={false} toastError={false}>
      <input type="hidden" name="from" value={from} />
      <Fields />
    </ActionForm>
  );
}
