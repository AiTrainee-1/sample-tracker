// Stage engine for sample orders. Pure and deterministic: used by Server
// Actions, the data loaders, the demo seeder and the stage editor in the
// browser. Dates are "YYYY-MM-DD" factory-local calendar days.
//
// Rules
//  - A stage's deadline is counted from the latest completion of the stages it
//    follows (`after`), or from the sample order date when it follows nothing.
//  - `after` may only point at stages above it in the list. Removing or moving
//    a stage re-points its dependants at what it followed, so the plan always
//    stays connected and can never loop.
//  - A group (Fabric Side) finishes when its sub-stages finish.
//  - A recorded delay pushes the stage's deadline out by the extra days; every
//    stage that follows it moves with it.
import { CONFIRMATION_STAGE, FABRIC_TYPES, STAGE_DEF, STAGE_HEALTH_META, STAGE_LIBRARY, type FabricType, type StageHealth, type StageRole, type StageStatus } from "@/lib/domain";
import { addDaysISO, diffDays } from "@/lib/format";

/* -------------------------------------------------------------------------- */
/* Configuration (what the merchandiser sets up on the order form)            */
/* -------------------------------------------------------------------------- */

export type StageConfig = {
  key: string;
  name: string;
  /** Key of the group this sub-stage belongs to (Fabric Side). */
  parent: string | null;
  role: StageRole | null;
  after: string[];
  /** Days from the reference date to the deadline. */
  days: number;
  /** Lower end of the library range, for the "6-8 days" hint (= days for custom stages). */
  minDays: number;
};

export function fabricDays(type: FabricType) {
  return FABRIC_TYPES[type];
}

/** All 19 library stages (with the 3 fabric sub-stages), ready for a new order. */
export function defaultStageConfig(fabricType: FabricType = "regular"): StageConfig[] {
  const fabric = fabricDays(fabricType);
  return STAGE_LIBRARY.map((d) => ({
    key: d.key,
    name: d.name,
    parent: d.parent ?? null,
    role: d.role ?? null,
    after: [...d.after],
    days: d.fabric ? fabric.max : d.max,
    minDays: d.fabric ? fabric.min : d.min,
  }));
}

/** Switches the Fabric Side timelines between regular (8-10 d) and special (15-18 d). */
export function applyFabricType<T extends StageConfig>(stages: T[], fabricType: FabricType): T[] {
  const f = fabricDays(fabricType);
  return stages.map((s) => (STAGE_DEF[s.key]?.fabric ? { ...s, days: f.max, minDays: f.min } : s));
}

type Shape = { key: string; parent?: string | null; role?: StageRole | null };

export const isGroup = (s: { role?: StageRole | null }) => s.role === "group";

/** Group stages that still have sub-stages are rolled up from them (no own actions). */
export function hasChildren(stages: Array<{ parent?: string | null }>, key: string) {
  return stages.some((s) => s.parent === key);
}

/** Leaf = a stage the merchandiser updates (not a group header with sub-stages). */
export function isLeaf(stages: Shape[], s: Shape) {
  return !(isGroup(s) && hasChildren(stages, s.key));
}

/**
 * Makes a stage list consistent:
 *  - unique keys, sub-stages directly below their group (orphans become top-level)
 *  - `after` only refers to stages above (never to its own group); anything else
 *    is replaced by what that stage itself followed.
 * `lookup` gives the `after` of stages that are no longer in the list.
 */
export function normalizeStages<T extends StageConfig>(input: T[], lookup: Map<string, string[]> = new Map()): T[] {
  // 1. unique keys
  const seen = new Set<string>();
  let list = input.filter((s) => (seen.has(s.key) ? false : (seen.add(s.key), true)));

  // 2. groups keep their children right below them
  const groups = new Set(list.filter((s) => isGroup(s)).map((s) => s.key));
  list = list.map((s) => (s.parent && !groups.has(s.parent) ? { ...s, parent: null } : s));
  const ordered: T[] = [];
  for (const s of list) {
    if (s.parent) continue;
    ordered.push(s);
    if (isGroup(s)) ordered.push(...list.filter((c) => c.parent === s.key));
  }

  // 3. dependencies only point upwards
  const deps = new Map<string, string[]>(lookup);
  for (const s of ordered) deps.set(s.key, s.after);
  const out: T[] = [];
  ordered.forEach((s, i) => {
    const allowed = new Set(ordered.slice(0, i).map((x) => x.key));
    if (s.parent) allowed.delete(s.parent);
    const expand = (ref: string, trail: Set<string>): string[] => {
      if (allowed.has(ref)) return [ref];
      if (trail.has(ref)) return [];
      trail.add(ref);
      const next = deps.get(ref) ?? STAGE_DEF[ref]?.after ?? [];
      return next.flatMap((r) => expand(r, trail));
    };
    const after = [...new Set(s.after.flatMap((r) => (r === s.key ? [] : expand(r, new Set([s.key])))))];
    out.push({ ...s, after });
  });
  return out;
}

/** Removes a stage (a group takes its sub-stages with it); its followers now follow what it followed. */
export function removeStage<T extends StageConfig>(stages: T[], key: string): T[] {
  const lookup = new Map(stages.map((s) => [s.key, s.after]));
  const gone = new Set([key, ...stages.filter((s) => s.parent === key).map((s) => s.key)]);
  return normalizeStages(
    stages.filter((s) => !gone.has(s.key)),
    lookup,
  );
}

/** Moves a stage up or down among its siblings (a group moves with its sub-stages). */
export function moveStage<T extends StageConfig>(stages: T[], key: string, dir: -1 | 1): T[] {
  const lookup = new Map(stages.map((s) => [s.key, s.after]));
  const target = stages.find((s) => s.key === key);
  if (!target) return stages;
  // Blocks: a top-level stage (with its sub-stages) or a single sub-stage.
  const siblings = stages.filter((s) => s.parent === target.parent);
  const idx = siblings.findIndex((s) => s.key === key);
  const swapWith = siblings[idx + dir];
  if (!swapWith) return stages;
  const blockOf = (s: T) => (s.parent ? [s] : [s, ...stages.filter((c) => c.parent === s.key)]);
  const a = blockOf(dir === -1 ? swapWith : target);
  const b = blockOf(dir === -1 ? target : swapWith);
  const first = stages.indexOf(a[0]!);
  const rest = stages.filter((s) => !a.includes(s) && !b.includes(s));
  const next = [...rest.slice(0, first), ...b, ...a, ...rest.slice(first)];
  return normalizeStages(next, lookup);
}

/**
 * Moves a stage to position `to` among its siblings (drag and drop). A top-level stage takes its
 * sub-stages along; a sub-stage stays under its parent. Links that would now point downwards are
 * re-pointed the same way as moveStage does.
 */
export function reorderStages<T extends StageConfig>(stages: T[], key: string, to: number): T[] {
  const lookup = new Map(stages.map((s) => [s.key, s.after]));
  const target = stages.find((s) => s.key === key);
  if (!target) return stages;
  const siblings = stages.filter((s) => s.parent === target.parent);
  const from = siblings.indexOf(target);
  const dest = Math.max(0, Math.min(siblings.length - 1, to));
  if (from === dest) return stages;
  const order = siblings.filter((s) => s !== target);
  order.splice(dest, 0, target);
  let next: T[];
  if (target.parent) {
    const first = stages.indexOf(siblings[0]!);
    const rest = stages.filter((s) => s.parent !== target.parent);
    next = [...rest.slice(0, first), ...order, ...rest.slice(first)];
  } else {
    next = order.flatMap((s) => [s, ...stages.filter((c) => c.parent === s.key)]);
  }
  return normalizeStages(next, lookup);
}

/** A new custom stage placed at the end, following the last stage that is not order confirmation. */
export function newCustomStage(stages: StageConfig[], name: string, days: number): StageConfig {
  const tail = [...stages].reverse().find((s) => s.key !== CONFIRMATION_STAGE && !s.parent);
  const key = `custom_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return { key, name, parent: null, role: null, after: tail ? [tail.key] : [], days, minDays: days };
}

/** Inserts a custom stage before Order Confirmation (or at the end). */
export function insertStage<T extends StageConfig>(stages: T[], stage: T): T[] {
  const at = stages.findIndex((s) => s.key === CONFIRMATION_STAGE);
  const next = at === -1 ? [...stages, stage] : [...stages.slice(0, at), stage, ...stages.slice(at)];
  return normalizeStages(next);
}

/* -------------------------------------------------------------------------- */
/* Planning                                                                    */
/* -------------------------------------------------------------------------- */

export type PlanInput = Shape &
  Pick<StageConfig, "after" | "days"> & {
    /** Total extra days recorded through Delay on this stage. */
    delayDays: number;
  };

export type PlannedDates = {
  /** Current plan (includes recorded delays, upstream and own). */
  plannedStart: string;
  plannedEnd: string;
  /** The original plan, before any delay was recorded. */
  baselineStart: string;
  baselineEnd: string;
};

/** Planned dates for every stage, from the order date and the dependency chain. */
export function planDates(stages: PlanInput[], orderDate: string): Map<string, PlannedDates> {
  const byKey = new Map(stages.map((s) => [s.key, s]));
  const children = new Map<string, PlanInput[]>();
  for (const s of stages) if (s.parent) children.set(s.parent, [...(children.get(s.parent) ?? []), s]);
  const memo = new Map<string, PlannedDates>();
  const visiting = new Set<string>();

  const max = (a: string, b: string) => (b > a ? b : a);
  const min = (a: string, b: string) => (b < a ? b : a);

  const plan = (key: string): PlannedDates | null => {
    const hit = memo.get(key);
    if (hit) return hit;
    const s = byKey.get(key);
    if (!s || visiting.has(key)) return null;
    visiting.add(key);

    let start = orderDate;
    let baseStart = orderDate;
    for (const ref of s.after) {
      const d = plan(ref);
      if (!d) continue;
      start = max(start, d.plannedEnd);
      baseStart = max(baseStart, d.baselineEnd);
    }
    let result: PlannedDates = {
      plannedStart: start,
      plannedEnd: addDaysISO(start, Math.max(0, s.days) + Math.max(0, s.delayDays)),
      baselineStart: baseStart,
      baselineEnd: addDaysISO(baseStart, Math.max(0, s.days)),
    };
    const kids = children.get(key);
    if (isGroup(s) && kids?.length) {
      const dates = kids.map((k) => plan(k.key)).filter((d): d is PlannedDates => !!d);
      if (dates.length)
        result = {
          plannedStart: dates.reduce((m, d) => min(m, d.plannedStart), dates[0]!.plannedStart),
          plannedEnd: dates.reduce((m, d) => max(m, d.plannedEnd), dates[0]!.plannedEnd),
          baselineStart: dates.reduce((m, d) => min(m, d.baselineStart), dates[0]!.baselineStart),
          baselineEnd: dates.reduce((m, d) => max(m, d.baselineEnd), dates[0]!.baselineEnd),
        };
    }
    visiting.delete(key);
    memo.set(key, result);
    return result;
  };

  for (const s of stages) plan(s.key);
  return memo;
}

/* -------------------------------------------------------------------------- */
/* Health                                                                      */
/* -------------------------------------------------------------------------- */

export const DUE_SOON_DAYS = 2;

export type HealthInput = { status: StageStatus; plannedStart: string; plannedEnd: string; delayDays: number };

export function stageHealth(s: HealthInput, today: string): StageHealth {
  if (s.status === "done") return s.delayDays > 0 ? "done_delayed" : "done_on_time";
  const left = diffDays(today, s.plannedEnd);
  if (left < 0) return "overdue";
  if (left === 0) return "due_today";
  if (left <= DUE_SOON_DAYS) return "due_soon";
  if (s.status === "in_progress") return "in_progress";
  return s.plannedStart <= today ? "not_started" : "upcoming";
}

/** Done is blocked while a stage is overdue: the merchandiser records a Delay first. */
export function canMarkDone(s: HealthInput, today: string) {
  return s.status !== "done" && today <= s.plannedEnd;
}
export function canRecordDelay(s: HealthInput, today: string) {
  return s.status !== "done" && today > s.plannedEnd;
}

const HEALTH_RANK: Record<StageHealth, number> = {
  overdue: 6,
  due_today: 5,
  due_soon: 4,
  in_progress: 3,
  not_started: 2,
  upcoming: 1,
  done_delayed: 0,
  done_on_time: 0,
};
export function worstHealth(list: StageHealth[]): StageHealth | null {
  let worst: StageHealth | null = null;
  for (const h of list) if (STAGE_HEALTH_META[h].open && (!worst || HEALTH_RANK[h] > HEALTH_RANK[worst])) worst = h;
  return worst;
}

/** Roll-up status of a group from its sub-stages. */
export function groupStatus(kids: Array<{ status: StageStatus }>): StageStatus {
  if (kids.length && kids.every((k) => k.status === "done")) return "done";
  return kids.some((k) => k.status !== "pending") ? "in_progress" : "pending";
}

/** The next stage to forward a sample order to after `key` is done: the next open stage in the list. */
export function nextStageKey(stages: Array<Shape & { status: StageStatus }>, key: string): string | null {
  const leafs = stages.filter((s) => isLeaf(stages, s));
  const i = leafs.findIndex((s) => s.key === key);
  const after = leafs.slice(i + 1).find((s) => s.status !== "done");
  return after?.key ?? null;
}
