// Roles, permissions and per-role navigation. Pure data: used by proxy.ts,
// the Data Access Layer, Server Actions and client navigation.
import type { DepartmentKey, Tone } from "@/lib/domain";

export const ROLES = [
  "admin",
  "md",
  "merchandiser",
  "sample_manager",
  "pattern_master",
  "fabric_coordinator",
  "cutting_master",
  "embellishment_coordinator",
  "qc_inspector",
  "finishing_supervisor",
  "dispatch_coordinator",
] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

type RoleInfo = {
  label: string;
  description: string;
  home: string;
  /** Departments whose stages this role may start / complete. */
  departments: DepartmentKey[];
  tone: Tone;
  portal: string;
};

export const ROLE_INFO: Record<Role, RoleInfo> = {
  admin: {
    label: "Administrator",
    description: "Full control: users, workflow, masters and every sample.",
    home: "/admin",
    departments: ["merchandising", "pattern", "fabric", "cutting", "embellishment", "stitching", "quality", "finishing", "dispatch"],
    tone: "rose",
    portal: "Admin Portal",
  },
  md: {
    label: "Managing Director",
    description: "Executive dashboards, costs, delays and bulk conversion (read-only).",
    home: "/md",
    departments: [],
    tone: "violet",
    portal: "MD Portal",
  },
  merchandiser: {
    label: "Merchandiser",
    description: "Buyers, orders, sample planning, dispatch, buyer feedback and bulk POs.",
    home: "/merchandising",
    departments: ["merchandising", "dispatch"],
    tone: "indigo",
    portal: "Merchandising",
  },
  sample_manager: {
    label: "Sample Room In-charge",
    description: "Tailors, daily stitching output, attendance and sample-room costs.",
    home: "/sample-room",
    departments: ["stitching"],
    tone: "blue",
    portal: "Sample Room",
  },
  pattern_master: { label: "Pattern Master", description: "Pattern making and grading.", home: "/my-work", departments: ["pattern"], tone: "indigo", portal: "Pattern Room" },
  fabric_coordinator: { label: "Fabric Coordinator", description: "Yarn, knitting, dyeing / lab dip and compacting.", home: "/my-work", departments: ["fabric"], tone: "sky", portal: "Fabric Desk" },
  cutting_master: { label: "Cutting Master", description: "Sample cutting.", home: "/my-work", departments: ["cutting"], tone: "amber", portal: "Cutting" },
  embellishment_coordinator: { label: "Print & Embroidery Coordinator", description: "Printing and embroidery strike-offs.", home: "/my-work", departments: ["embellishment"], tone: "pink", portal: "Embellishment" },
  qc_inspector: { label: "QC Inspector", description: "Checking and measurement approval.", home: "/my-work", departments: ["quality"], tone: "emerald", portal: "Quality" },
  finishing_supervisor: { label: "Finishing Supervisor", description: "Ironing and packing.", home: "/my-work", departments: ["finishing"], tone: "teal", portal: "Finishing" },
  dispatch_coordinator: { label: "Dispatch Coordinator", description: "Courier dispatch to buyers.", home: "/my-work", departments: ["dispatch"], tone: "orange", portal: "Dispatch" },
};

export const PERMISSIONS = {
  manageUsers: ["admin"],
  manageWorkflow: ["admin"],
  manageSettings: ["admin"],
  viewExecutive: ["admin", "md"],
  manageBuyers: ["admin", "merchandiser"],
  manageOrders: ["admin", "merchandiser"],
  manageSamples: ["admin", "merchandiser"],
  recordFeedback: ["admin", "merchandiser"],
  manageConversion: ["admin", "merchandiser"],
  manageProduction: ["admin", "sample_manager"],
  viewProduction: ["admin", "md", "sample_manager"],
  viewCosts: ["admin", "md", "merchandiser", "sample_manager"],
  editCosts: ["admin", "merchandiser", "sample_manager"],
  viewConversion: ["admin", "md", "merchandiser"],
  /** May update a stage of any department (coordinators / overrides). */
  updateAnyStage: ["admin", "merchandiser"],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function canUpdateDepartment(role: Role, department: DepartmentKey): boolean {
  return can(role, "updateAnyStage") || ROLE_INFO[role].departments.includes(department);
}

export function hasWorkQueue(role: Role): boolean {
  return ROLE_INFO[role].departments.length > 0;
}

/* -------------------------------------------------------------------------- */
/* Navigation                                                                   */
/* -------------------------------------------------------------------------- */

export type NavItem = { href: string; label: string; icon: string; tone: Tone; exact?: boolean };
export type NavSection = { title: string; items: NavItem[] };

const I = {
  buyers: { href: "/buyers", label: "Buyers", icon: "Building2", tone: "indigo" },
  orders: { href: "/orders", label: "Orders & Styles", icon: "FolderKanban", tone: "violet" },
  samples: { href: "/samples", label: "Samples", icon: "Shirt", tone: "blue" },
  tracker: { href: "/tracker", label: "Sample Locator", icon: "MapPinned", tone: "teal" },
  conversion: { href: "/conversion", label: "Bulk Conversion", icon: "Repeat2", tone: "emerald" },
  myWork: { href: "/my-work", label: "My Work Queue", icon: "ListChecks", tone: "orange" },
  sampleRoom: { href: "/sample-room", label: "Sample Room", icon: "Factory", tone: "blue", exact: true },
  production: { href: "/sample-room/production", label: "Daily Production", icon: "ClipboardPen", tone: "sky" },
  tailors: { href: "/sample-room/tailors", label: "Tailors", icon: "Users", tone: "pink" },
  performance: { href: "/sample-room/performance", label: "Tailor Performance", icon: "Gauge", tone: "amber" },
  mdOverview: { href: "/md", label: "Executive Overview", icon: "LayoutDashboard", tone: "violet", exact: true },
  mdPipeline: { href: "/md/pipeline", label: "Pipeline & Delays", icon: "Workflow", tone: "orange" },
  mdProduction: { href: "/md/production", label: "Production & Costs", icon: "IndianRupee", tone: "emerald" },
  mdConversion: { href: "/md/conversion", label: "Conversion Analytics", icon: "TrendingUp", tone: "teal" },
  mdBuyers: { href: "/md/buyers", label: "Buyer Portfolio", icon: "Globe2", tone: "sky" },
  admin: { href: "/admin", label: "Control Center", icon: "ShieldCheck", tone: "rose", exact: true },
  users: { href: "/admin/users", label: "Users & Roles", icon: "UserCog", tone: "indigo" },
  workflow: { href: "/admin/workflow", label: "Workflow Stages", icon: "Route", tone: "violet" },
  settings: { href: "/admin/settings", label: "Settings", icon: "Settings2", tone: "slate" },
  activity: { href: "/admin/activity", label: "Activity Log", icon: "History", tone: "amber" },
  merch: { href: "/merchandising", label: "My Desk", icon: "LayoutDashboard", tone: "indigo", exact: true },
} satisfies Record<string, NavItem>;

export function navFor(role: Role): NavSection[] {
  switch (role) {
    case "admin":
      return [
        { title: "Administration", items: [I.admin, I.users, I.workflow, I.settings, I.activity] },
        { title: "Executive", items: [I.mdOverview, I.mdPipeline, I.mdProduction, I.mdConversion, I.mdBuyers] },
        { title: "Sampling", items: [I.buyers, I.orders, I.samples, I.tracker, I.conversion, I.myWork] },
        { title: "Sample Room", items: [I.sampleRoom, I.production, I.tailors, I.performance] },
      ];
    case "md":
      return [
        { title: "MD Portal", items: [I.mdOverview, I.mdPipeline, I.mdProduction, I.mdConversion, I.mdBuyers] },
        { title: "Drill Down", items: [I.tracker, I.samples, I.orders, I.buyers, I.conversion, I.performance] },
      ];
    case "merchandiser":
      return [
        { title: "Merchandising", items: [I.merch, I.myWork, I.conversion] },
        { title: "Sampling", items: [I.buyers, I.orders, I.samples, I.tracker] },
      ];
    case "sample_manager":
      return [
        { title: "Sample Room", items: [I.sampleRoom, I.production, I.tailors, I.performance] },
        { title: "Sampling", items: [{ ...I.myWork, label: "Stitching Queue" }, I.samples, I.tracker, I.orders] },
      ];
    default:
      return [
        { title: ROLE_INFO[role].portal, items: [I.myWork] },
        { title: "Sampling", items: [I.samples, I.tracker, I.orders] },
      ];
  }
}

/** Route prefixes guarded by role in proxy.ts (optimistic; the DAL re-checks). */
export const ROUTE_GUARDS: Array<{ prefix: string; roles: readonly Role[] }> = [
  { prefix: "/admin", roles: PERMISSIONS.manageUsers },
  { prefix: "/md", roles: PERMISSIONS.viewExecutive },
  { prefix: "/merchandising", roles: PERMISSIONS.manageOrders },
  { prefix: "/sample-room/performance", roles: PERMISSIONS.viewProduction },
  { prefix: "/sample-room/tailors", roles: PERMISSIONS.viewProduction },
  { prefix: "/sample-room", roles: PERMISSIONS.manageProduction },
  { prefix: "/conversion", roles: PERMISSIONS.viewConversion },
];
