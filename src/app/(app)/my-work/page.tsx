import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ListChecks, MessageSquare, Truck } from "lucide-react";
import { BuyerTag, DelayChip, PriorityBadge, SampleTypeBadge, StageHealthBadge } from "@/components/samples/badges";
import { StageActions } from "@/components/samples/sample-actions";
import { Icon } from "@/components/ui/icon";
import { CountUp, Stagger, StaggerItem } from "@/components/ui/motion";
import { ButtonLink, Card, EmptyState, PageHeader, StatTile } from "@/components/ui/primitives";
import { TONE } from "@/components/ui/tone";
import { requireUser } from "@/lib/dal";
import { DEPARTMENTS, type DepartmentKey } from "@/lib/domain";
import { cn, diffDays, formatDateShort, formatNumber } from "@/lib/format";
import { can, ROLE_INFO } from "@/lib/roles";
import { getToday, loadSamples } from "@/lib/server/data";
import type { SampleView, StageView } from "@/lib/types";

export const metadata: Metadata = { title: "My work" };

type Item = { sample: SampleView; stage: StageView };

function WorkCard({ item, today, canOverride }: { item: Item; today: string; canOverride: boolean }) {
  const { sample: s, stage } = item;
  const dep = DEPARTMENTS[stage.department];
  const special = stage.key === "dispatch" || stage.key === "feedback";
  return (
    <div className={cn("glass-card group relative overflow-hidden p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift", stage.health === "overdue" && "ring-1 ring-rose-200")}>
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", TONE[dep.tone].bar)} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href={`/samples/${s.id}`} className="flex items-center gap-2">
            <span className="font-mono text-[13px] font-bold text-ink-900 group-hover:text-brand">{s.code}</span>
            <PriorityBadge priority={s.priority} />
          </Link>
          <p className="mt-0.5 truncate text-sm font-semibold text-ink-800">{s.styleNo}</p>
          <BuyerTag buyer={s.buyer} showCode={false} className="mt-0.5 text-xs" />
        </div>
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl ring-1 [&_svg]:size-4", TONE[dep.tone].soft)}>
          <Icon name={dep.icon} />
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <SampleTypeBadge type={s.type} round={s.round} isFinal={s.isFinal} />
        <span className="text-[11px] text-ink-500">{formatNumber(s.quantity)} pcs</span>
      </div>
      <div className="mt-3 rounded-xl bg-ink-50/80 p-2.5">
        <p className="text-[13px] font-bold text-ink-800">{stage.name}</p>
        <p className="text-[11px] text-ink-500">
          Plan {formatDateShort(stage.plannedStart)} → {formatDateShort(stage.plannedEnd)}
          {stage.actualStart && ` · started ${formatDateShort(stage.actualStart)}`}
        </p>
        <div className="mt-1.5 flex items-center justify-between gap-2">
          <StageHealthBadge health={stage.health} />
          {stage.delayDays > 0 ? <DelayChip days={stage.delayDays} /> : stage.dueInDays > 0 ? <span className="text-[11px] font-medium text-ink-500">{stage.dueInDays}d left</span> : null}
        </div>
        {stage.holdReason && stage.status === "on_hold" && <p className="mt-1 text-[11px] font-semibold text-orange-600">Hold: {stage.holdReason}</p>}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        {special ? (
          <ButtonLink href={`/samples/${s.id}`} size="xs" variant={stage.key === "dispatch" ? "primary" : "soft"}>
            {stage.key === "dispatch" ? <Truck /> : <MessageSquare />}
            {stage.key === "dispatch" ? "Record dispatch" : "Record feedback"}
          </ButtonLink>
        ) : (
          <StageActions sampleId={s.id} stage={stage} today={today} canAct canOverride={canOverride} locked={false} />
        )}
        <Link href={`/samples/${s.id}`} className="text-ink-300 transition-colors hover:text-brand" aria-label={`Open ${s.code}`}>
          <ArrowRight className="size-4" />
        </Link>
      </div>
    </div>
  );
}

function Section({ title, hint, items, today, canOverride, tone }: { title: string; hint: string; items: Item[]; today: string; canOverride: boolean; tone: string }) {
  if (!items.length) return null;
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-center gap-2">
        <span className={cn("size-2 rounded-full", tone)} />
        <h2 className="text-[15px] font-bold text-ink-900">{title}</h2>
        <span className="rounded-md bg-ink-100 px-1.5 font-mono text-xs font-bold text-ink-600">{items.length}</span>
        <span className="hidden text-xs text-ink-500 sm:inline">· {hint}</span>
      </div>
      <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {items.map((it) => (
          <StaggerItem key={`${it.sample.id}-${it.stage.id}`}>
            <WorkCard item={it} today={today} canOverride={canOverride} />
          </StaggerItem>
        ))}
      </Stagger>
    </section>
  );
}

export default async function MyWorkPage() {
  const user = await requireUser();
  const info = ROLE_INFO[user.role];
  const departments = new Set<DepartmentKey>(info.departments);
  const today = getToday();

  if (!departments.size) {
    return (
      <>
        <PageHeader title="My work queue" icon="ListChecks" tone="orange" />
        <Card>
          <EmptyState title="No department queue for your role" description="Your portal shows dashboards instead of a stage queue." action={<ButtonLink href={info.home}>Go to my portal</ButtonLink>} />
        </Card>
      </>
    );
  }

  const samples = await loadSamples({ status: { $in: ["planned", "in_progress", "on_hold", "submitted"] } }, { sort: { plannedStart: 1 } });
  const canOverride = can(user.role, "updateAnyStage");
  const feedbackRole = can(user.role, "recordFeedback");

  const current: Item[] = [];
  const upcoming: Item[] = [];
  for (const s of samples) {
    if (s.status === "submitted") {
      const fb = s.stages.find((st) => st.key === "feedback");
      if (fb && feedbackRole) current.push({ sample: s, stage: fb });
      continue;
    }
    if (s.current && departments.has(s.current.department)) current.push({ sample: s, stage: s.current });
    // Not yet with us: the next stage in my department within a week.
    const next = s.stages.find((st, i) => i > (s.stages.indexOf(s.current!) ?? -1) && st.status === "pending" && departments.has(st.department));
    if (next && s.current?.department !== next.department && diffDays(today, next.projectedStart) <= 7) upcoming.push({ sample: s, stage: next });
  }
  const byUrgency = (a: Item, b: Item) => b.stage.delayDays - a.stage.delayDays || a.stage.dueInDays - b.stage.dueInDays;
  const overdue = current.filter((i) => i.stage.health === "overdue" && i.stage.key !== "feedback").sort(byUrgency);
  const hold = current.filter((i) => i.stage.status === "on_hold");
  const active = current.filter((i) => i.stage.status === "in_progress" && i.stage.health !== "overdue" && i.stage.key !== "feedback").sort(byUrgency);
  const ready = current.filter((i) => i.stage.status === "pending" && i.stage.health !== "overdue").sort(byUrgency);
  const feedback = current.filter((i) => i.stage.key === "feedback").sort(byUrgency);

  const doneThisWeek = samples
    .flatMap((s) => s.stages.filter((st) => st.status === "completed" && st.updatedByName === user.name && st.actualEnd && diffDays(st.actualEnd, today) <= 7))
    .length;

  return (
    <>
      <PageHeader
        eyebrow={info.portal}
        title="My work queue"
        subtitle={`Stages waiting in ${[...departments].map((d) => DEPARTMENTS[d].label).join(", ")}. Start and finish them here; dates go straight into the TNA.`}
        icon="ListChecks"
        tone="orange"
      />
      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatTile label="Overdue" value={<CountUp value={overdue.length} />} icon="CalendarClock" tone="rose" />
        <StatTile label="In progress" value={<CountUp value={active.length} />} icon="Activity" tone="blue" />
        <StatTile label="Ready to start" value={<CountUp value={ready.length} />} icon="ListChecks" tone="sky" />
        <StatTile label="On hold" value={<CountUp value={hold.length} />} icon="Clock" tone="amber" />
        <StatTile label="Done by me · 7 days" value={<CountUp value={doneThisWeek} />} icon="CircleCheck" tone="emerald" className="col-span-2 lg:col-span-1" />
      </div>

      {current.length + upcoming.length === 0 ? (
        <Card>
          <EmptyState icon={<CheckCircle2 />} title="All clear" description="Nothing is waiting in your department right now." />
        </Card>
      ) : (
        <>
          <Section title="Overdue" hint="past the planned finish date" items={overdue} today={today} canOverride={canOverride} tone="bg-rose-500" />
          <Section title="In progress" hint="started, finish on time" items={active} today={today} canOverride={canOverride} tone="bg-blue-500" />
          <Section title="Ready to start" hint="previous stages are done" items={ready} today={today} canOverride={canOverride} tone="bg-sky-400" />
          <Section title="On hold" hint="blocked, resume when cleared" items={hold} today={today} canOverride={canOverride} tone="bg-amber-500" />
          <Section title="Awaiting buyer feedback" hint="record the buyer's decision" items={feedback} today={today} canOverride={canOverride} tone="bg-violet-500" />
          {upcoming.length > 0 && (
            <section>
              <div className="mb-3 flex items-center gap-2">
                <ListChecks className="size-4 text-ink-400" />
                <h2 className="text-[15px] font-bold text-ink-900">Coming to you this week</h2>
                <span className="rounded-md bg-ink-100 px-1.5 font-mono text-xs font-bold text-ink-600">{upcoming.length}</span>
              </div>
              <Card className="divide-y divide-ink-100">
                {upcoming
                  .sort((a, b) => a.stage.projectedStart.localeCompare(b.stage.projectedStart))
                  .map(({ sample: s, stage }) => (
                    <Link key={`${s.id}-${stage.id}`} href={`/samples/${s.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-brand/[0.03]">
                      <span className="font-mono text-[13px] font-bold text-ink-900">{s.code}</span>
                      <span className="min-w-0 flex-1 truncate text-sm text-ink-600">
                        {s.styleNo} · {s.buyer.name}
                      </span>
                      <span className="hidden text-xs text-ink-500 sm:inline">
                        {stage.name} expected {formatDateShort(stage.projectedStart)}
                      </span>
                      <span className="text-xs font-semibold text-ink-700">now at {s.current?.name}</span>
                    </Link>
                  ))}
              </Card>
            </section>
          )}
        </>
      )}
    </>
  );
}
