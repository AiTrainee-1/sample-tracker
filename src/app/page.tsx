import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Loader } from "@/components/brand/loader";
import { getCurrentUser } from "@/lib/dal";
import { ROLE_INFO } from "@/lib/roles";

/** "/" normally never renders (proxy.ts redirects); this is the fallback. */
async function ToHome() {
  const user = await getCurrentUser();
  redirect(user ? ROLE_INFO[user.role].home : "/login");
  return null;
}

export default function RootPage() {
  return (
    <Suspense fallback={<Loader full />}>
      <ToHome />
    </Suspense>
  );
}
