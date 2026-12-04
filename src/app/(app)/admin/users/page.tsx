import type { Metadata } from "next";
import { Info, Pencil, Power, Trash2, UserPlus, Users } from "lucide-react";
import { createUser, deleteUser, toggleUserActive, updateUser } from "@/app/actions/admin";
import { UserForm } from "@/components/admin/forms";
import { ActionButton, Dialog } from "@/components/ui/dialog";
import { FilterBar, FilterSelect, FilterTabs, SearchInput } from "@/components/ui/filters";
import { Reveal, Stagger, StaggerItem } from "@/components/ui/motion";
import { Avatar, Badge, Card, EmptyState, IconTile, PageHeader, SectionTitle, Table, Td, Th, buttonStyles, trHover } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";
import { requirePermission } from "@/lib/dal";
import { DEPARTMENTS } from "@/lib/domain";
import { cn, timeAgo } from "@/lib/format";
import { PERMISSIONS, ROLE_INFO, ROLES, isRole, navFor, type Permission, type Role } from "@/lib/roles";
import { getNow, listUsers } from "@/lib/server/data";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Users & Roles" };

const PERMISSION_LABEL: Partial<Record<Permission, string>> = {
  manageUsers: "Users",
  manageWorkflow: "Workflow",
  viewExecutive: "Executive dashboards",
  manageBuyers: "Buyers",
  manageOrders: "Orders",
  manageSamples: "Samples",
  recordFeedback: "Buyer feedback",
  manageConversion: "Bulk POs",
  manageProduction: "Daily production",
  viewProduction: "Production reports",
  viewCosts: "Costs",
};

function permissionsOf(role: Role): string[] {
  return (Object.keys(PERMISSION_LABEL) as Permission[]).filter((p) => (PERMISSIONS[p] as readonly Role[]).includes(role)).map((p) => PERMISSION_LABEL[p]!);
}

export default async function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  const me = await requirePermission("manageUsers");
  const sp = await searchParams;
  const now = getNow();
  const users = await listUsers();

  const status = firstParam(sp.status) ?? "active";
  const roleParam = firstParam(sp.role);
  const role = isRole(roleParam) ? roleParam : null;
  const q = (firstParam(sp.q) ?? "").trim().toLowerCase();

  const counts = { active: users.filter((u) => u.active).length, inactive: users.filter((u) => !u.active).length, all: users.length };
  const shown = users.filter(
    (u) =>
      (status === "all" || (status === "inactive" ? !u.active : u.active)) &&
      (!role || u.role === role) &&
      (!q || u.name.toLowerCase().includes(q) || u.username.includes(q) || u.email.toLowerCase().includes(q)),
  );

  return (
    <div>
      <PageHeader
        eyebrow="Admin Portal"
        title="Users & Roles"
        subtitle="Create accounts, assign each person a role-specific portal, reset passwords and switch access off."
        icon="UserCog"
        tone="indigo"
        actions={
          <Dialog
            title="Add a user"
            description="They sign in with the username and password you set here."
            icon={<IconTile name="UserCog" tone="indigo" />}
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

      <FilterBar className="mb-4">
        <FilterTabs
          param="status"
          options={[
            { value: "active", label: "Active", count: counts.active },
            { value: "inactive", label: "Inactive", count: counts.inactive },
            { value: "all", label: "All", count: counts.all },
          ]}
        />
        <FilterSelect param="role" label="Role" placeholder="All roles" options={ROLES.map((r) => ({ value: r, label: ROLE_INFO[r].label }))} />
        <SearchInput placeholder="Name, username or email" className="sm:ml-auto sm:w-72" />
      </FilterBar>

      <Reveal>
        <Card className="mb-8 overflow-hidden">
          {shown.length === 0 ? (
            <EmptyState
              icon={<Users />}
              title={users.length <= 1 ? "Only the administrator so far" : "No users match these filters"}
              description={users.length <= 1 ? "Add the MD, merchandisers, the sample-room in-charge and department heads so each gets their own portal." : "Try another status, role or search."}
            />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>User</Th>
                  <Th>Role & portal</Th>
                  <Th className="hidden lg:table-cell">Contact</Th>
                  <Th>Status</Th>
                  <Th className="hidden md:table-cell">Last sign-in</Th>
                  <Th align="right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {shown.map((u) => {
                  const info = ROLE_INFO[u.role];
                  const self = u.id === me.id;
                  return (
                    <tr key={u.id} className={cn(trHover, !u.active && "opacity-60")}>
                      <Td>
                        <div className="flex items-center gap-3">
                          <Avatar name={u.name} tone={info.tone} />
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate font-semibold text-ink-900">
                              {u.name}
                              {self && <Badge tone="sky">You</Badge>}
                              {u.isDemo && <Badge tone="violet">Demo</Badge>}
                            </p>
                            <p className="truncate font-mono text-xs text-ink-500">@{u.username}</p>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <Badge tone={info.tone} dot>
                          {info.label}
                        </Badge>
                        <p className="mt-1 text-[11px] text-ink-500">{info.portal}</p>
                      </Td>
                      <Td className="hidden text-xs text-ink-600 lg:table-cell">
                        {u.phone || u.email ? (
                          <>
                            {u.phone && <p>{u.phone}</p>}
                            {u.email && <p className="truncate text-ink-500">{u.email}</p>}
                          </>
                        ) : (
                          <span className="text-ink-300">—</span>
                        )}
                      </Td>
                      <Td>
                        {u.isSystemAdmin ? (
                          <Badge tone="rose">.env admin</Badge>
                        ) : u.active ? (
                          <Badge tone="emerald" dot>
                            Active
                          </Badge>
                        ) : (
                          <Badge tone="slate">Inactive</Badge>
                        )}
                      </Td>
                      <Td className="hidden text-xs text-ink-600 md:table-cell">{u.lastLoginAt ? timeAgo(u.lastLoginAt, now) : <span className="text-ink-400">Never</span>}</Td>
                      <Td align="right">
                        {u.isSystemAdmin ? (
                          <span className="text-[11px] text-ink-400">Managed in .env</span>
                        ) : (
                          <div className="flex justify-end gap-1.5">
                            <Dialog
                              title={`Edit ${u.name}`}
                              description={`@${u.username}`}
                              icon={<Avatar name={u.name} tone={info.tone} />}
                              trigger={
                                <button type="button" className={buttonStyles("secondary", "xs")} title="Edit">
                                  <Pencil /> <span className="hidden xl:inline">Edit</span>
                                </button>
                              }
                            >
                              <UserForm action={updateUser.bind(null, u.id)} user={u} />
                            </Dialog>
                            {!self && (
                              <ActionButton
                                action={toggleUserActive.bind(null, u.id)}
                                size="xs"
                                variant={u.active ? "ghost" : "success"}
                                title={u.active ? "Deactivate" : "Activate"}
                                confirm={u.active ? `Deactivate ${u.name}? They are signed out and cannot sign in until re-activated.` : undefined}
                              >
                                <Power /> <span className="hidden xl:inline">{u.active ? "Deactivate" : "Activate"}</span>
                              </ActionButton>
                            )}
                            {!self && !u.lastLoginAt && (
                              <ActionButton action={deleteUser.bind(null, u.id)} size="xs" variant="ghost" title="Delete" confirm={`Delete ${u.name} permanently?`}>
                                <Trash2 className="text-rose-500" />
                              </ActionButton>
                            )}
                          </div>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
      </Reveal>

      {/* ------------------------------------------------------- role guide */}
      <SectionTitle>What each role sees</SectionTitle>
      <Stagger className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ROLES.map((r) => {
          const info = ROLE_INFO[r];
          const pages = navFor(r).flatMap((s) => s.items.map((i) => i.label));
          const perms = permissionsOf(r);
          const active = users.filter((u) => u.role === r && u.active).length;
          return (
            <StaggerItem key={r}>
              <Card className="relative h-full overflow-hidden p-5">
                <div aria-hidden className={cn("pointer-events-none absolute -top-12 -right-12 size-32 rounded-full bg-gradient-to-br opacity-15 blur-2xl", TONE[info.tone].tile)} />
                <div className="relative flex items-start gap-3">
                  <IconTile name={r === "md" ? "LayoutDashboard" : r === "admin" ? "ShieldCheck" : r === "merchandiser" ? "ClipboardList" : r === "sample_manager" ? "Factory" : DEPARTMENTS[info.departments[0] ?? "merchandising"].icon} tone={info.tone} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center justify-between gap-2 font-bold text-ink-900">
                      {info.label}
                      <span className="shrink-0 font-mono text-xs font-semibold text-ink-500">{active} active</span>
                    </p>
                    <p className="text-xs text-ink-500">{info.description}</p>
                  </div>
                </div>
                <div className="relative mt-4 space-y-2.5 text-xs">
                  <p>
                    <span className="font-semibold text-ink-700">Lands on </span>
                    <code className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-[11px] text-ink-700">{info.home}</code>
                  </p>
                  <div>
                    <p className="mb-1 font-semibold text-ink-700">Pages</p>
                    <div className="flex flex-wrap gap-1">
                      {pages.map((p) => (
                        <span key={p} className="rounded-md bg-white/80 px-1.5 py-0.5 text-[11px] text-ink-600 ring-1 ring-ink-200/70">
                          {p}
                        </span>
                      ))}
                    </div>
                  </div>
                  {perms.length > 0 && (
                    <p className="text-ink-600">
                      <span className="font-semibold text-ink-700">Can change: </span>
                      {perms.join(", ")}
                    </p>
                  )}
                  {info.departments.length > 0 && r !== "admin" && (
                    <p className="text-ink-600">
                      <span className="font-semibold text-ink-700">Updates stages in: </span>
                      {info.departments.map((d) => DEPARTMENTS[d].label).join(", ")}
                    </p>
                  )}
                </div>
              </Card>
            </StaggerItem>
          );
        })}
      </Stagger>
      <p className="mt-6 flex items-center gap-2 text-xs text-ink-500">
        <Info className="size-3.5" /> The default administrator comes from ADMIN_USERNAME / ADMIN_PASSWORD in the server environment and cannot be edited here.
      </p>
    </div>
  );
}
