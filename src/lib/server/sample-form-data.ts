import "server-only";
import { GARMENT_LABEL, GARMENT_SAM, type SampleTypeKey } from "@/lib/domain";
import type { OrderOption, TemplateOption } from "@/components/forms/sample-form";
import { getSettings, getStageTemplates } from "@/lib/server/core";
import { getToday, listMerchandisers, loadOrders, loadSamples } from "@/lib/server/data";

/** Everything the sample planning form needs. */
export async function loadSampleFormData() {
  const samples = await loadSamples({}, { sort: { createdAt: 1 } });
  const [orders, templates, settings, merchandisers] = await Promise.all([loadOrders({ cancelled: { $ne: true } }, samples), getStageTemplates(), getSettings(), listMerchandisers()]);
  const rounds = new Map<string, Partial<Record<SampleTypeKey, number>>>();
  for (const s of samples) {
    const r = rounds.get(s.orderId) ?? {};
    r[s.type] = Math.max(r[s.type] ?? 0, s.round);
    rounds.set(s.orderId, r);
  }
  const orderOptions: OrderOption[] = orders.map((o) => ({
    id: o.id,
    label: `${o.styleNo} · ${o.styleName} — ${o.buyer.name}`,
    buyerName: o.buyer.name,
    garmentLabel: GARMENT_LABEL[o.garmentType],
    sam: GARMENT_SAM[o.garmentType],
    rounds: rounds.get(o.id) ?? {},
    merchandiserId: o.merchandiserId,
  }));
  const templateOptions: TemplateOption[] = templates.map((t) => ({
    key: t.key,
    name: t.name,
    department: t.department,
    days: t.days,
    optional: t.optional,
    defaultOn: t.defaultOn,
    system: t.system,
    description: t.description,
  }));
  return { orderOptions, templateOptions, settings, merchandisers, today: getToday() };
}
