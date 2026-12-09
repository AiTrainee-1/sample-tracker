// Roles, permissions and per-role navigation. Pure data: used by proxy.ts,
// the Data Access Layer, Server Actions and client navigation.
//
// Three portals:
//   admin         users & access, Gmail follow-ups, sample orders, and every MD view
//   merchandiser  sample orders, buyers, stage updates, bulk conversion, notifications, chat
//   md            monitoring: sample orders, TNA sheet, monitor, bulk conversion, chat, team
import type { Tone } from "@/lib/domain";

export const ROLES = ["admin", "merchandiser", "md"] as const;
export type Role = (typeof ROLES)[number];

/** Roles the admin can create (the admin account itself comes from .env). */
export const MANAGED_ROLES = ["merchandiser", "md"] as const satisfies readonly Role[];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

type RoleInfo = { label: string; description: string; home: string; tone: Tone; portal: string };

export const ROLE_INFO: Record<Role, RoleInfo> = {
  admin: {
    label: "Administrator",
    description: "Manages users and access, Gmail follow-ups and sample orders, and sees every MD view.",
    home: "/admin",
    tone: "rose",
    portal: "Admin Portal",
  },
  merchandiser: {
    label: "Merchandiser",
    description: "Creates sample orders and buyers, updates every stage, tracks bulk conversion.",
    home: "/sample-orders",
    tone: "indigo",
    portal: "Merchandiser Portal",
  },
  md: {
    label: "Managing Director",
    description: "Monitors every sample order: TNA sheet, delays, follow-ups and bulk conversion.",
    home: "/md",
    tone: "violet",
    portal: "MD Portal",
  },
};

/**
 * Accounts saved by the first version of the app can still carry a role that no longer exists
 * (sample_manager, pattern_master, ...). They have no portal and cannot sign in until the
 * administrator gives them one, but pages that list users must not break on them.
 */
const NO_PORTAL: RoleInfo = { label: "No portal", description: "Role from an earlier version of the app.", home: "/login", tone: "amber", portal: "No portal" };

/** Display info for any stored role, including old ones (see NO_PORTAL). */
export function roleInfo(role: unknown): RoleInfo {
  return isRole(role) ? ROLE_INFO[role] : NO_PORTAL;
}

export const PERMISSIONS = {
  /** Admin: MD and merchandiser accounts. */
  manageUsers: ["admin"],
  /** Admin: Gmail SMTP and the daily follow-up emails. */
  manageMail: ["admin"],
  /** Overview dashboard, TNA sheet, Monitor and the team overview. */
  monitor: ["md", "admin"],
  /** Email a merchandiser about one sample order / stage. */
  queryMerchandiser: ["md", "admin"],
  /** Create sample orders. */
  createOrders: ["merchandiser"],
  /** Edit order details and stage set-up, reassign, cancel or delete. */
  editOrders: ["merchandiser", "admin"],
  /** Done / Delay / Remarks / files on stages. */
  updateStages: ["merchandiser"],
  manageBuyers: ["merchandiser"],
  manageConversion: ["merchandiser"],
  /** Read every sample order and buyer. */
  viewOrders: ["merchandiser", "md", "admin"],
  chat: ["merchandiser", "md"],
  notifications: ["merchandiser", "md"],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

/* -------------------------------------------------------------------------- */
/* Navigation                                                                   */
/* -------------------------------------------------------------------------- */

/** `badge` names a live counter the shell fills in (unread notifications / chat). */
/** `short` is the label under the icon in the phone bottom bar. */
export type NavItem = { href: string; label: string; short: string; icon: string; tone: Tone; exact?: boolean; badge?: "notifications" | "chat" };
export type NavSection = { title: string; items: NavItem[] };

const I = {
  users: { href: "/admin", label: "Users & Access", short: "Users", icon: "UserCog", tone: "rose", exact: true },
  mail: { href: "/admin/email", label: "Gmail Follow-ups", short: "Gmail", icon: "Mail", tone: "orange" },

  orders: { href: "/sample-orders", label: "Sample Orders", short: "Orders", icon: "Shirt", tone: "blue" },
  buyers: { href: "/buyers", label: "Buyers", short: "Buyers", icon: "Building2", tone: "sky" },
  status: { href: "/status", label: "Sample Order Status", short: "Status", icon: "ListChecks", tone: "teal" },
  conversion: { href: "/conversion", label: "Bulk Conversion", short: "Bulk", icon: "Repeat2", tone: "emerald" },
  notifications: { href: "/notifications", label: "Notifications", short: "Alerts", icon: "Bell", tone: "amber", badge: "notifications" },
  chat: { href: "/chat", label: "Chat", short: "Chat", icon: "MessagesSquare", tone: "violet", badge: "chat" },

  overview: { href: "/md", label: "Overview", short: "Overview", icon: "LayoutDashboard", tone: "violet", exact: true },
  tna: { href: "/md/tna", label: "TNA Sheet", short: "TNA", icon: "CalendarClock", tone: "teal" },
  monitor: { href: "/monitor", label: "Monitor", short: "Monitor", icon: "Radar", tone: "rose" },
  team: { href: "/team", label: "Users", short: "Users", icon: "UsersRound", tone: "indigo" },
} satisfies Record<string, NavItem>;

export function navFor(role: Role): NavSection[] {
  switch (role) {
    case "admin":
      return [
        { title: "Administration", items: [I.users, I.mail] },
        { title: "Sample Orders", items: [I.orders] },
        { title: "Monitoring", items: [I.overview, I.tna, I.monitor, I.conversion] },
      ];
    case "md":
      return [
        { title: "Monitoring", items: [I.overview, I.orders, I.tna, I.monitor, I.conversion] },
        { title: "Team", items: [I.chat, I.team] },
      ];
    case "merchandiser":
      return [
        { title: "Sampling", items: [I.orders, I.buyers, I.status, I.conversion] },
        { title: "Team", items: [I.notifications, I.chat] },
      ];
  }
}

/** The four sections each role reaches most on a phone (bottom bar); the rest sit under "More". */
const PHONE_TABS = ["/sample-orders", "/md", "/admin", "/md/tna", "/status", "/chat", "/buyers"];
export function phoneTabs(nav: NavSection[]): NavItem[] {
  const all = nav.flatMap((s) => s.items);
  const picked = PHONE_TABS.filter((h) => all.some((i) => i.href === h)).slice(0, 4);
  return all.filter((i) => picked.includes(i.href));
}

/** Route prefixes guarded by role in proxy.ts (optimistic; every page re-checks in the DAL). First match wins. */
export const ROUTE_GUARDS: Array<{ prefix: string; roles: readonly Role[] }> = [
  { prefix: "/admin", roles: PERMISSIONS.manageUsers },
  { prefix: "/md", roles: PERMISSIONS.monitor },
  { prefix: "/monitor", roles: PERMISSIONS.monitor },
  { prefix: "/team", roles: PERMISSIONS.monitor },
  { prefix: "/status", roles: PERMISSIONS.updateStages },
  { prefix: "/chat", roles: PERMISSIONS.chat },
  { prefix: "/notifications", roles: PERMISSIONS.notifications },
  { prefix: "/buyers", roles: PERMISSIONS.viewOrders },
  { prefix: "/sample-orders", roles: PERMISSIONS.viewOrders },
  { prefix: "/conversion", roles: PERMISSIONS.viewOrders },
];
