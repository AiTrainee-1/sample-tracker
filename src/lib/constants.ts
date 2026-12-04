// Shared constants (safe to import from both server and client components).
// Edit these lists to match your own sampling workflow.

export const SAMPLE_STATUSES = [
  "requested",
  "in_progress",
  "ready",
  "dispatched",
  "revision",
  "approved",
  "rejected",
  "cancelled",
] as const;
export type SampleStatus = (typeof SAMPLE_STATUSES)[number];

export const STATUS_LABELS: Record<SampleStatus, string> = {
  requested: "Requested",
  in_progress: "In Progress",
  ready: "Ready",
  dispatched: "Dispatched",
  revision: "Revision Needed",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

export const STATUS_STYLES: Record<SampleStatus, string> = {
  requested: "bg-slate-100 text-slate-700 ring-slate-200",
  in_progress: "bg-blue-50 text-blue-700 ring-blue-200",
  ready: "bg-violet-50 text-violet-700 ring-violet-200",
  dispatched: "bg-amber-50 text-amber-800 ring-amber-200",
  revision: "bg-orange-50 text-orange-700 ring-orange-200",
  approved: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  rejected: "bg-red-50 text-red-700 ring-red-200",
  cancelled: "bg-zinc-100 text-zinc-500 ring-zinc-200",
};

/** Statuses where work is still pending on our side (used for "overdue"). */
export const OPEN_STATUSES: SampleStatus[] = ["requested", "in_progress", "ready", "revision"];

export const SAMPLE_TYPES = [
  "Development",
  "Proto",
  "Fit",
  "Size Set",
  "Pre-Production",
  "Top of Production",
  "Salesman",
  "Photo Shoot",
  "Lab Dip",
  "Fabric / Trim",
  "Other",
] as const;
export type SampleType = (typeof SAMPLE_TYPES)[number];

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export const PRIORITY_STYLES: Record<Priority, string> = {
  low: "text-slate-500",
  normal: "text-slate-700",
  high: "text-orange-600",
  urgent: "text-red-600 font-semibold",
};

export const ROLES = ["admin", "member"] as const;
export type Role = (typeof ROLES)[number];

export const PAGE_SIZE = 20;

export const SESSION_COOKIE = "st_session";
