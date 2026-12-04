import Link from "next/link";
import { Monogram } from "@/components/brand/logo";
import { buttonStyles } from "@/components/ui/primitives";

export default function NotFound() {
  return (
    <div className="app-canvas flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <Monogram className="animate-float w-24 drop-shadow-[0_10px_24px_rgba(35,160,216,0.35)]" />
      <p className="mt-8 font-mono text-sm font-bold text-brand">404</p>
      <h1 className="mt-2 text-2xl font-extrabold text-ink-900">This page went missing in dispatch</h1>
      <p className="mt-2 max-w-md text-sm text-ink-500">The sample, order or page you are looking for does not exist or was removed.</p>
      <Link href="/" className={buttonStyles("primary", "md", "mt-6")}>
        Back to my home
      </Link>
    </div>
  );
}
