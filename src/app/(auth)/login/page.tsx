import type { Metadata } from "next";
import { Suspense } from "react";
import { ShieldCheck } from "lucide-react";
import { Monogram } from "@/components/brand/logo";
import { Sphere } from "@/components/brand/scene";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="flex flex-1 flex-col">
      {/* Phone: brand and greeting over the glowing background */}
      <div className="relative flex min-h-[38dvh] flex-col px-7 pt-[max(env(safe-area-inset-top),1.5rem)] pb-14 text-white lg:hidden">
        <Sphere className="top-[22%] right-7 size-[72px]" />
        <Sphere className="top-[58%] right-5 size-6" style={{ animationDelay: "-3s" }} />
        <div className="flex items-center gap-3">
          <Monogram className="w-11 drop-shadow-[0_8px_18px_rgba(239,138,118,0.5)]" shine={false} />
          <span className="rounded-full bg-white/10 px-3 py-1 text-[10.5px] font-bold tracking-[0.2em] text-[#f6d9a8] uppercase ring-1 ring-white/15 backdrop-blur-md">
            Sample Tracker
          </span>
        </div>
        <div className="mt-auto pt-10">
          <p className="animate-fade-up text-[34px] leading-[1.08] font-extrabold tracking-tight">Welcome back</p>
          <p className="animate-fade-up mt-2 max-w-[17rem] text-[14.5px] leading-snug text-white/75" style={{ animationDelay: "80ms" }}>
            Every sample, every stage. Sign in to pick up where you left off.
          </p>
        </div>
      </div>

      {/* The form: a frosted sheet rising from the bottom on phones, a glass card on desktop */}
      <div className="animate-fade-up relative -mt-6 flex flex-1 flex-col rounded-t-[32px] border-t border-white/60 bg-white/[0.97] px-6 pt-9 pb-[max(env(safe-area-inset-bottom),1.75rem)] shadow-[0_-24px_60px_-28px_rgb(0_0_0/0.7)] backdrop-blur-xl lg:mt-0 lg:block lg:flex-none lg:rounded-[28px] lg:border lg:border-white/70 lg:bg-white/[0.97] lg:p-10 lg:shadow-[inset_0_1px_0_rgb(255_255_255),0_40px_90px_-30px_rgb(0_0_0/0.7)]">
        <div className="mb-7 lg:mb-8">
          <h1 className="text-[20px] leading-tight font-extrabold tracking-tight text-[#22182f] lg:text-[30px]">
            <span className="lg:hidden">Sign in to your account</span>
            <span className="hidden lg:inline">Welcome back</span>
          </h1>
          <p className="mt-1 text-[13.5px] text-[#6f6480] lg:mt-1.5 lg:text-[14.5px]">Enter your username and password to continue.</p>
        </div>
        <Suspense>
          <LoginForm />
        </Suspense>
        <p className="mt-auto flex items-center justify-center gap-1.5 pt-8 text-[12.5px] text-[#9a90a6] lg:mt-8 lg:pt-0">
          <ShieldCheck className="size-3.5" aria-hidden />
          Accounts are created by your administrator.
        </p>
      </div>
    </div>
  );
}
