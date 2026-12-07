import { Suspense, type ReactNode } from "react";
import { cookies } from "next/headers";
import { Loader } from "@/components/brand/loader";
import { AppShell } from "@/components/shell/app-shell";
import { requireUser } from "@/lib/dal";
import { formatWeekday, todayISO } from "@/lib/format";
import { can, navFor, ROLE_INFO } from "@/lib/roles";

async function Shell({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const info = ROLE_INFO[user.role];
  const collapsed = (await cookies()).get("ukt_sidebar")?.value === "1";
  return (
    <AppShell
      user={{
        name: user.name,
        username: user.username,
        roleLabel: info.label,
        portal: info.portal,
        tone: info.tone,
        home: info.home,
        canSearch: can(user.role, "viewOrders"),
        features: { chat: can(user.role, "chat"), notifications: can(user.role, "notifications") },
      }}
      nav={navFor(user.role)}
      today={formatWeekday(todayISO())}
      collapsed={collapsed}
    >
      {children}
    </AppShell>
  );
}

/** Static shell shown while the session is checked (also the prerendered shell). */
function ShellFallback() {
  return (
    <div className="app-canvas min-h-dvh">
      <aside className="fixed inset-y-0 left-0 hidden w-[264px] bg-gradient-to-b from-navy-900 via-navy-950 to-[#050a16] lg:block" />
      <div className="lg:pl-[264px]">
        <div className="h-14 border-b border-white/60 bg-white/65" />
        <Loader full label="Opening your workspace…" />
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
