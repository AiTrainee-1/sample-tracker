"use client";

// Error boundary for every signed-in page: the sidebar and header stay usable and the
// person can retry, instead of the whole app turning into Next's blank error screen.
import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { buttonStyles } from "@/components/ui/primitives";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="grid min-h-[60vh] place-items-center px-2">
      <div className="glass-card w-full max-w-md p-6 text-center sm:p-8">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-lg">
          <AlertTriangle className="size-6" aria-hidden />
        </span>
        <h1 className="mt-4 text-[19px] font-extrabold tracking-tight text-ink-900">This page hit a problem</h1>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-500">
          Something went wrong while loading it. Try again; if it keeps happening, send the administrator the reference below.
        </p>
        {digest && <p className="mt-3 inline-block rounded-lg bg-ink-50 px-2.5 py-1 font-mono text-[12px] text-ink-600 ring-1 ring-ink-100">Reference {digest}</p>}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => retry()} className={buttonStyles("primary", "md")}>
            <RotateCcw /> Try again
          </button>
          <Link href="/" className={buttonStyles("secondary", "md")}>
            <Home /> Home
          </Link>
        </div>
      </div>
    </div>
  );
}
