import Link from "next/link";
import { buttonStyles } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-sm text-indigo-600">404</p>
      <h1 className="mt-2 text-2xl font-semibold text-slate-900">Page not found</h1>
      <p className="mt-2 text-sm text-slate-500">The sample or page you&apos;re looking for doesn&apos;t exist or was deleted.</p>
      <Link href="/dashboard" className={`${buttonStyles("primary")} mt-6`}>
        Back to dashboard
      </Link>
    </div>
  );
}
