import type { Metadata } from "next";
import { Info, Pencil, Power, Trash2, UserPlus, Users } from "lucide-react";
import { createUser, deleteUser, toggleUserActive, updateUser } from "@/app/actions/admin";
import { DemoPanel } from "@/components/admin/demo-panel";
import { UserForm } from "@/components/admin/user-form";
import { ActionButton, Dialog } from "@/components/ui/dialog";
import { FilterBar, FilterTabs, SearchInput } from "@/components/ui/filters";
import { Reveal, Stagger, StaggerItem } from "@/components/ui/motion";
import { Avatar, Badge, Card, EmptyState, IconTile, PageHeader, StatTile, Table, Td, Th, buttonStyles, trHover } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { cn, timeAgo } from "@/lib/format";
import { isRole, MANAGED_ROLES, roleInfo } from "@/lib/roles";
import { getNow, listUsers } from "@/lib/server/data";
import { demoCounts, listDemoAccounts } from "@/lib/server/demo";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Users & Access" };

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin">) {
  const me = await requirePermission("manageUsers");
  const sp = await searchParams;
  const now = getNow();
  const [all, demo, demoAccounts] = await Promise.all([listUsers(), demoCounts(), listDemoAccounts()]);
  // The administrator account lives in .env; this page manages the people it creates.
  const users = all.filter((u) => !u.isSystemAdmin && u.role !== "admin");

  const roleTab = firstParam(sp.role) ?? "all";
  // Everyone by default: a switched-off account is still an account (dimmed, with its badge), not a hidden one.
  const status = firstParam(sp.status) ?? "all";
  const q = (firstParam(sp.q) ?? "").trim().toLowerCase();
  const inRole = users.filter((u) => roleTab === "all" || u.role === roleTab);
  const shown = inRole
    .filter(
      (u) =>
        (status === "all" || (status === "inactive" ? !u.active : u.active)) &&
        (!q || u.name.toLowerCase().includes(q) || u.username.includes(q) || u.email.toLowerCase().includes(q)),
    )
    .sort((a, b) => Number(b.active) - Number(a.active)); // active first, switched off after (stable within each)
  const activeIn = (role: string) => users.filter((u) => u.role === role && u.active).length;
  const inactive = users.filter((u) => !u.active).length;

  return (
    <div>
      <PageHeader
        eyebrow="Admin Portal"
        title="Users & Access"
        subtitle="Create merchandiser and MD accounts, set their sign-in details and switch access on or off."
        icon="UserCog"
        tone="rose"
        actions={
          <Dialog
            title="New account"
            description="They sign in with the username and password you set here."
            icon={<IconTile name="UserCog" tone="rose" />}
            trigger={
              <button type="button" className={buttonStyles("primary")}>
                <UserPlus /> Add user
              </button>
            }
          >
            <UserForm action={createUser} />
          </Dialog>
        }
      />

      <Stagger className="mb-6 grid gap-3 sm:grid-cols-3">
        <StaggerItem>
          <StatTile label="Merchandisers" value={activeIn("merchandiser")} hint="enter and update all sample data" icon="ClipboardList" tone="indigo" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="MD accounts" value={activeIn("md")} hint="monitor dashboards and the TNA sheet" icon="LayoutDashboard" tone="violet" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Access switched off" value={inactive} hint="cannot sign in · Restore to let them back" icon="Ban" tone="slate" href="/admin?status=inactive" />
        </StaggerItem>
      </Stagger>

      <FilterBar className="mb-4">
        <FilterTabs
          param="role"
          options={[
            { value: "all", label: "Everyone", count: users.length },
            ...MANAGED_ROLES.map((r) => ({ value: r, label: r === "md" ? "MD" : "Merchandisers", count: users.filter((u) => u.role === r).length })),
          ]}
        />
        <FilterTabs
          param="status"
          options={[
            { value: "all", label: "All", count: inRole.length },
            { value: "active", label: "Active", count: inRole.filter((u) => u.active).length },
            { value: "inactive", label: "Switched off", count: inRole.filter((u) => !u.active).length },
          ]}
        />
        <SearchInput placeholder="Name, username or email" className="sm:ml-auto sm:w-72" />
      </FilterBar>

      <Reveal>
        <Card className="mb-8 overflow-hidden">
          {shown.length === 0 ? (
            <EmptyState
              icon={<Users />}
              title={users.length === 0 ? "No accounts yet" : "No accounts match these filters"}
              description={users.length === 0 ? "Add your merchandisers (they enter all sample data) and the MD (who monitors it)." : "Try another role, status or search."}
            />
          ) : (
            <Table stack>
              <thead>
                <tr>
                  <Th>User</Th>
                  <Th>Portal</Th>
                  <Th className="hidden lg:table-cell">Contact</Th>
                  <Th>Access</Th>
                  <Th className="hidden md:table-cell">Last sign-in</Th>
                  <Th align="right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {shown.map((u) => {
                  // Accounts from the first version of the app may carry a role that no longer exists.
                  const info = roleInfo(u.role);
                  const noPortal = !isRole(u.role);
                  return (
                    <tr key={u.id} className={cn(trHover, !u.active && "opacity-60")}>
                      <Td>
                        <div className="flex items-center gap-3">
                          <Avatar name={u.name} tone={info.tone} />
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate font-semibold text-ink-900">
                              {u.name}
                              {u.isDemo && <Badge tone="violet">Demo</Badge>}
                            </p>
                            <p className="truncate font-mono text-xs text-ink-500">@{u.username}</p>
                          </div>
                        </div>
                      </Td>
                      <Td label="Portal">
                        <Badge tone={info.tone} dot>
                          {info.portal}
                        </Badge>
                        {noPortal && (
                          <p className="mt-1 max-w-[220px] text-[11px] leading-snug text-ink-500">
                            Old role <span className="font-mono">{String(u.role)}</span>. Edit to give them the Merchandiser or MD portal.
                          </p>
                        )}
                      </Td>
                      <Td label="Contact" className="hidden text-xs text-ink-600 lg:table-cell">
                        {u.phone || u.email ? (
                          <>
                            {u.phone && <p>{u.phone}</p>}
                            {u.email && <p className="truncate text-ink-500">{u.email}</p>}
                          </>
                        ) : (
                          <span className="text-ink-300">—</span>
                        )}
                      </Td>
                      <Td label="Access">
                        {u.active ? (
                          <Badge tone="emerald" dot>
                            Active
                          </Badge>
                        ) : (
                          <Badge tone="slate">Switched off</Badge>
                        )}
                      </Td>
                      <Td label="Last sign-in" className="hidden text-xs text-ink-600 md:table-cell">
                        {u.lastLoginAt ? timeAgo(u.lastLoginAt, now) : <span className="text-ink-400">Never</span>}
                      </Td>
                      <Td align="right">
                        <div className="flex justify-end gap-1.5 max-md:justify-start">
                          <Dialog
                            title={`Edit ${u.name}`}
                            description={`@${u.username}`}
                            icon={<Avatar name={u.name} tone={info.tone} />}
                            trigger={
                              <button type="button" className={buttonStyles("secondary", "xs")} title="Edit or reset password">
                                <Pencil /> <span className="hidden max-md:inline xl:inline">Edit</span>
                              </button>
                            }
                          >
                            <UserForm action={updateUser.bind(null, u.id)} user={u} />
                          </Dialog>
                          <ActionButton
                            action={toggleUserActive.bind(null, u.id)}
                            size="xs"
                            variant={u.active ? "ghost" : "success"}
                            title={u.active ? "Switch off access" : "Restore access"}
                            confirm={u.active ? `Switch off ${u.name}'s access? They are signed out and cannot sign in until restored.` : undefined}
                          >
                            <Power /> <span className="hidden max-md:inline xl:inline">{u.active ? "Switch off" : "Restore"}</span>
                          </ActionButton>
                          {!u.lastLoginAt && (
                            <ActionButton action={deleteUser.bind(null, u.id)} size="xs" variant="ghost" title="Delete" confirm={`Delete ${u.name}'s account permanently?`}>
                              <Trash2 className="text-rose-500" />
                            </ActionButton>
                          )}
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
      </Reveal>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Reveal delay={0.05}>
          <DemoPanel counts={demo} accounts={demoAccounts} />
        </Reveal>
        <Reveal delay={0.1}>
          <Card className="h-full p-5">
            <h2 className="mb-2 flex items-center gap-2 text-[15px] font-bold text-ink-900">
              <Info className="size-4 text-brand" /> How access works
            </h2>
            <ul className="list-disc space-y-1.5 pl-5 text-[13px] text-ink-600">
              <li>
                <b className="text-ink-800">Merchandisers</b> enter and update everything: buyers, sample orders, stage plans and progress, sample production, costs and bulk
                conversion.
              </li>
              <li>
                <b className="text-ink-800">MDs</b> see all of it live in the MD portal (dashboards, TNA sheet, delays and analytics) but cannot change anything.
              </li>
              <li>Switching off an account signs that person out immediately. Accounts with history are switched off rather than deleted.</li>
              <li>
                Your own sign-in (<code className="font-mono text-xs">{me.username}</code>) comes from ADMIN_USERNAME and ADMIN_PASSWORD on the server.
              </li>
            </ul>
          </Card>
        </Reveal>
      </div>
    </div>
  );
}
