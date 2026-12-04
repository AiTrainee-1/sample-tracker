import type { Metadata } from "next";
import { ArrowDown, ArrowUp, Lock, Pencil, Plus, Power, Trash2 } from "lucide-react";
import { deleteStage, moveStage, saveStage, toggleStageActive } from "@/app/actions/admin";
import { StageForm } from "@/components/admin/forms";
import { ActionButton, Dialog } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { Reveal, Stagger, StaggerItem } from "@/components/ui/motion";
import { Badge, Card, IconTile, PageHeader, SectionTitle, StatTile, buttonStyles } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";
import { requirePermission } from "@/lib/dal";
import { DEPARTMENTS, SYSTEM_STAGE, type DepartmentKey } from "@/lib/domain";
import { cn } from "@/lib/format";
import { getSettings, getStageTemplates } from "@/lib/server/core";

export const metadata: Metadata = { title: "Workflow Stages" };

const TAIL = new Set<string>([SYSTEM_STAGE.dispatch, SYSTEM_STAGE.feedback]);

export default async function WorkflowPage() {
  await requirePermission("manageWorkflow");
  const [stages, settings] = await Promise.all([getStageTemplates(true), getSettings()]);

  const live = stages.filter((s) => s.active);
  // A "typical" sample: every required stage plus optional stages that are on by default.
  const typical = live.filter((s) => !s.optional || s.defaultOn);
  const daysOf = (s: (typeof stages)[number]) => (s.key === SYSTEM_STAGE.feedback ? settings.feedbackDays : s.days);
  const toDispatch = typical.filter((s) => s.key !== SYSTEM_STAGE.feedback).reduce((a, s) => a + s.days, 0);
  const maxWithAll = live.filter((s) => s.key !== SYSTEM_STAGE.feedback).reduce((a, s) => a + s.days, 0);
  const departments = new Set(live.map((s) => s.department));
  const movable = stages.filter((s) => !TAIL.has(s.key));

  const strip = typical.filter((s) => s.key !== SYSTEM_STAGE.feedback && s.days > 0);
  const stripTotal = strip.reduce((a, s) => a + s.days, 0) || 1;
  const legend = [...new Set(strip.map((s) => s.department))];

  return (
    <div>
      <PageHeader
        eyebrow="Admin Portal"
        title="Workflow Stages"
        subtitle="The stage route every new sample is planned from. Days are working days; the weekly off is skipped automatically."
        icon="Route"
        tone="violet"
        actions={
          <Dialog
            title="Add a stage"
            description="It is inserted just before Courier Dispatch; move it with the arrows."
            icon={<IconTile name="Route" tone="violet" />}
            trigger={
              <button type="button" className={buttonStyles("primary")}>
                <Plus /> Add stage
              </button>
            }
          >
            <StageForm action={saveStage.bind(null, null)} />
          </Dialog>
        }
      />

      <Stagger className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StaggerItem>
          <StatTile label="Active stages" value={live.length} hint={`${stages.length - live.length} disabled`} icon="Workflow" tone="violet" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Typical lead time" value={`${toDispatch} d`} hint="start → courier dispatch" icon="CalendarClock" tone="blue" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="With every option on" value={`${maxWithAll} d`} hint="yarn, print, embroidery…" icon="Layers" tone="amber" />
        </StaggerItem>
        <StaggerItem>
          <StatTile label="Departments" value={departments.size} hint={`+ ${settings.feedbackDays} d buyer feedback`} icon="Building2" tone="teal" />
        </StaggerItem>
      </Stagger>

      {/* Route preview */}
      <Reveal>
        <Card className="mb-6 p-5">
          <p className="mb-3 text-[13px] font-bold text-ink-800">
            Typical route to dispatch · <span className="font-mono">{toDispatch}</span> working days
          </p>
          <div className="flex h-9 w-full gap-[2px] overflow-hidden rounded-xl" role="img" aria-label={strip.map((s) => `${s.name} ${s.days} days`).join(", ")}>
            {strip.map((s) => (
              <div
                key={s.id}
                title={`${s.name}: ${s.days} day${s.days === 1 ? "" : "s"} · ${DEPARTMENTS[s.department].label}`}
                className={cn("flex min-w-0 items-center justify-center bg-gradient-to-br text-[10.5px] font-bold text-white first:rounded-l-xl last:rounded-r-xl", TONE[DEPARTMENTS[s.department].tone].tile)}
                style={{ width: `${(s.days / stripTotal) * 100}%` }}
              >
                <span className="truncate px-1">{s.days}d</span>
              </div>
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ink-600">
            {legend.map((d: DepartmentKey) => (
              <li key={d} className="flex items-center gap-1.5">
                <span className={cn("size-2.5 rounded-sm", TONE[DEPARTMENTS[d].tone].dot)} aria-hidden />
                {DEPARTMENTS[d].label}
              </li>
            ))}
          </ul>
        </Card>
      </Reveal>

      <SectionTitle>Stage route</SectionTitle>
      <Reveal>
        <Card className="overflow-hidden">
          <ol className="divide-y divide-ink-100">
            {stages.map((s, i) => {
              const dept = DEPARTMENTS[s.department];
              const tail = TAIL.has(s.key);
              const idx = movable.findIndex((m) => m.id === s.id);
              return (
                <li key={s.id} className={cn("group flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-brand/[0.03] sm:flex-row sm:items-center sm:px-5", !s.active && "bg-ink-50/60")}>
                  <div className={cn("flex min-w-0 flex-1 items-center gap-3", !s.active && "opacity-55")}>
                    <span className="w-6 shrink-0 text-right font-mono text-xs font-bold text-ink-400 tabular-nums">{i + 1}</span>
                    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl [&_svg]:size-[18px]", TONE[dept.tone].soft)}>
                      <Icon name={dept.icon} />
                    </span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-1.5 font-semibold text-ink-900">
                        {s.name}
                        {s.system && (
                          <Badge tone="slate" title="Required by the app (stitching log, dispatch and the conversion clock)">
                            <Lock className="size-3" /> System
                          </Badge>
                        )}
                        {s.optional && <Badge tone={s.defaultOn ? "sky" : "slate"}>{s.defaultOn ? "Optional · on by default" : "Optional · off by default"}</Badge>}
                        {!s.active && <Badge tone="amber">Disabled</Badge>}
                      </p>
                      <p className="truncate text-xs text-ink-500">
                        {dept.label}
                        {s.description ? ` · ${s.description}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 pl-9 sm:pl-0">
                    <span className="mr-2 rounded-lg bg-ink-100 px-2 py-1 font-mono text-xs font-bold text-ink-700 tabular-nums" title="Planned working days">
                      {daysOf(s)} d
                    </span>
                    {!tail && (
                      <>
                        <ActionButton action={moveStage.bind(null, s.id, "up")} size="xs" variant="ghost" title="Move up" className={cn(idx <= 0 && "invisible")}>
                          <ArrowUp />
                        </ActionButton>
                        <ActionButton action={moveStage.bind(null, s.id, "down")} size="xs" variant="ghost" title="Move down" className={cn(idx >= movable.length - 1 && "invisible")}>
                          <ArrowDown />
                        </ActionButton>
                      </>
                    )}
                    <Dialog
                      title={`Edit ${s.name}`}
                      description={s.key === SYSTEM_STAGE.feedback ? "The feedback wait itself is set in Settings." : "Changes apply to samples planned from now on."}
                      icon={<IconTile name={dept.icon} tone={dept.tone} />}
                      trigger={
                        <button type="button" className={buttonStyles("secondary", "xs")} title="Edit">
                          <Pencil /> <span className="hidden md:inline">Edit</span>
                        </button>
                      }
                    >
                      <StageForm action={saveStage.bind(null, s.id)} stage={s} />
                    </Dialog>
                    {!s.system && (
                      <>
                        <ActionButton action={toggleStageActive.bind(null, s.id)} size="xs" variant={s.active ? "ghost" : "success"} title={s.active ? "Disable" : "Enable"}>
                          <Power />
                        </ActionButton>
                        <ActionButton action={deleteStage.bind(null, s.id)} size="xs" variant="ghost" title="Delete" confirm={`Delete the ${s.name} stage? (A stage already used by samples can only be disabled.)`}>
                          <Trash2 className="text-rose-500" />
                        </ActionButton>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      </Reveal>
      <p className="mt-4 text-xs text-ink-500">
        Existing samples keep the plan they were created with. Use <b>Re-plan</b> on a sample to rebuild its open stages from today. Courier Dispatch and Buyer
        Feedback always close the route; the buyer-feedback wait is set in Settings ({settings.feedbackDays} days).
      </p>
    </div>
  );
}
