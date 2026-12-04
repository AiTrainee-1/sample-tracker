import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Archive, ArchiveRestore, Mail, Pencil, Phone, Plus, User } from "lucide-react";
import { toggleBuyerActive } from "@/app/actions/buyers";
import { ActivityFeed } from "@/components/activity-feed";
import { seriesColor } from "@/components/charts/palette";
import { OrdersTable } from "@/components/orders/orders-table";
import { SamplesTable } from "@/components/samples/samples-table";
import { ActionButton } from "@/components/ui/dialog";
import { CountUp, Reveal } from "@/components/ui/motion";
import { ButtonLink, Card, CardHeader, EmptyState, StatTile } from "@/components/ui/primitives";
import { requireUser } from "@/lib/dal";
import { formatPercent } from "@/lib/format";
import { can } from "@/lib/roles";
import { getBuyer, loadActivity, loadOrders, loadSamples, getNow } from "@/lib/server/data";
import { Types } from "mongoose";

export const metadata: Metadata = { title: "Buyer" };

export default async function BuyerPage({ params }: PageProps<"/buyers/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const buyer = await getBuyer(id);
  if (!buyer) notFound();

  const samples = await loadSamples({ buyer: new Types.ObjectId(id) }, { sort: { createdAt: 1 } });
  const [orders, activity] = await Promise.all([loadOrders({ buyer: new Types.ObjectId(id) }, samples), loadActivity({ buyer: new Types.ObjectId(id) }, 15)]);
  const now = getNow();
  const color = seriesColor(buyer.colorIndex);

  const open = samples.filter((s) => ["planned", "in_progress", "on_hold"].includes(s.status));
  const fedBack = samples.filter((s) => s.feedback);
  const approved = fedBack.filter((s) => s.feedback!.outcome === "approved").length;
  const decided = orders.filter((o) => o.conversion.status !== "open" || o.conversion.bucket === "overdue");
  const converted = orders.filter((o) => o.conversion.status === "converted");
  const poValue = converted.reduce((s, o) => s + (o.conversion.poValueInr ?? 0), 0);
  const delayed = open.filter((s) => s.delayDays > 0 || s.projectedSlipDays > 0).length;
  const canManage = can(user.role, "manageBuyers");

  return (
    <>
      <section className="glass-card animate-fade-up relative mb-6 overflow-hidden p-6">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full opacity-20 blur-3xl" style={{ background: color }} />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <span className="grid size-16 shrink-0 place-items-center rounded-3xl font-mono text-sm font-bold text-white shadow-xl" style={{ background: color }}>
              {buyer.code}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-[0.14em] text-brand uppercase">Buyer{!buyer.active && " · Archived"}</p>
              <h1 className="truncate text-2xl font-extrabold tracking-tight text-ink-900 md:text-3xl">{buyer.name}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-500">
                <span>
                  {buyer.country || "Country not set"} · {buyer.currency}
                </span>
                {buyer.contactPerson && (
                  <span className="inline-flex items-center gap-1">
                    <User className="size-3.5" /> {buyer.contactPerson}
                  </span>
                )}
                {buyer.email && (
                  <a href={`mailto:${buyer.email}`} className="inline-flex items-center gap-1 hover:text-brand">
                    <Mail className="size-3.5" /> {buyer.email}
                  </a>
                )}
                {buyer.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="size-3.5" /> {buyer.phone}
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {can(user.role, "manageOrders") && buyer.active && (
              <ButtonLink href={`/orders/new?buyer=${buyer.id}`}>
                <Plus /> New style
              </ButtonLink>
            )}
            {canManage && (
              <>
                <ButtonLink href={`/buyers/${buyer.id}/edit`} variant="secondary">
                  <Pencil /> Edit
                </ButtonLink>
                <ActionButton
                  action={toggleBuyerActive.bind(null, buyer.id)}
                  variant="ghost"
                  size="md"
                  confirm={buyer.active ? `Archive ${buyer.name}? Existing orders stay visible.` : undefined}
                  successMessage={buyer.active ? "Buyer archived" : "Buyer reactivated"}
                >
                  {buyer.active ? <Archive /> : <ArchiveRestore />}
                  {buyer.active ? "Archive" : "Reactivate"}
                </ActionButton>
              </>
            )}
          </div>
        </div>
        {buyer.notes && <p className="relative mt-4 rounded-xl bg-ink-50/80 p-3 text-sm whitespace-pre-line text-ink-600">{buyer.notes}</p>}
      </section>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatTile label="Styles developed" value={<CountUp value={orders.length} />} icon="FolderKanban" tone="violet" />
        <StatTile label="Samples in work" value={<CountUp value={open.length} />} icon="Shirt" tone="blue" hint={delayed ? `${delayed} delayed` : "All on plan"} />
        <StatTile label="Approval rate" value={fedBack.length ? <CountUp value={approved / fedBack.length} format="percent" /> : "—"} icon="BadgeCheck" tone="emerald" hint={`${approved} of ${fedBack.length} fed back`} />
        <StatTile
          label="Bulk conversion"
          value={decided.length ? formatPercent(converted.length / decided.length) : "—"}
          icon="Repeat2"
          tone="teal"
          hint={`${converted.length} won of ${decided.length} decided`}
        />
        <StatTile label="Bulk PO value" value={<CountUp value={poValue} format="compact" />} icon="IndianRupee" tone="amber" className="col-span-2 lg:col-span-1" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-6">
          <Reveal>
            <Card>
              <CardHeader title="Styles & orders" subtitle="Each style moves through samples towards a bulk order" icon="FolderKanban" tone="violet" />
              <div className="mt-4">
                {orders.length ? (
                  <OrdersTable orders={orders} showBuyer={false} />
                ) : (
                  <EmptyState title="No styles yet" description="Open a style / enquiry for this buyer to start sampling." />
                )}
              </div>
            </Card>
          </Reveal>
          <Reveal>
            <Card>
              <CardHeader title="Samples in work" subtitle="Live position of every open sample for this buyer" icon="MapPinned" tone="teal" />
              <div className="mt-4">{open.length ? <SamplesTable samples={open} showBuyer={false} compact /> : <EmptyState title="Nothing in work" description="No open samples right now." />}</div>
            </Card>
          </Reveal>
        </div>
        <Reveal>
          <Card className="p-5">
            <h2 className="mb-4 text-[15px] font-bold text-ink-900">Recent activity</h2>
            <ActivityFeed items={activity} now={now} />
          </Card>
        </Reveal>
      </div>
    </>
  );
}
