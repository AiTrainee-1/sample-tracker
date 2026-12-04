import type { Metadata } from "next";
import { Suspense } from "react";
import { Monogram } from "@/components/brand/logo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="animate-fade-up">
      <div className="mb-8 flex flex-col items-center text-center lg:items-start lg:text-left">
        <Monogram className="mb-5 w-16 drop-shadow-[0_8px_18px_rgba(35,160,216,0.35)] lg:hidden" shine={false} />
        <p className="text-[11px] font-bold tracking-[0.16em] text-brand uppercase">Welcome back</p>
        <h1 className="mt-1 text-[28px] font-extrabold tracking-tight text-ink-900">Sign in to your portal</h1>
        <p className="mt-1.5 text-sm text-ink-500">Use the username and password given by your administrator.</p>
      </div>
      <div className="glass-card p-6 sm:p-7">
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
      <p className="mt-6 text-center text-xs text-ink-400">
        Accounts are created by the administrator. Forgot your password? Ask the admin to reset it.
      </p>
    </div>
  );
}
