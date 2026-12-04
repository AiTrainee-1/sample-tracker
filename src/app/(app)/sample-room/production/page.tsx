import type { Metadata } from "next";
import { CalendarClock, UserPlus } from "lucide-react";
import { removeProductionLog, saveProduction } from "@/app/actions/production";
import { seriesColor } from "@/components/charts/palette";
import { effectiveSamRate, type EntrySampleOption, type EntryTailor } from "@/components/sample-room/calc";
import { ProductionEntry } from "@/components/sample-room/production-entry";
import { ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { requirePermission } from "@/lib/dal";
import { formatDate, isoToDate } from "@/lib/format";
import { getSettings } from "@/lib/server/core";
import { getToday, loadOpenSamples, loadProductionLogs } from "@/lib/server/data";
import { loadTailorsWithColors } from "@/lib/server/sample-room";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "Daily Production" };

export default async function DailyProductionPage({ searchParams }: PageProps<"/sample-room/production">) {
  await requirePermission("manageProduction");
  const today = getToday();
  const sp = await searchParams;

  const requested = firstParam(sp.date);
  const valid = !!requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && isoToDate(requested) !== null;
  const future = valid && requested! > today;
  const date = valid && !future ? requested! : today;

  const [settings, { tailors, colors }, logs, open] = await Promise.all([
    getSettings(),
    loadTailorsWithColors(),
    loadProductionLogs(date, date),
    loadOpenSamples(),
  ]);

  const logByTailor = new Map(logs.map((l) => [l.tailorId, l]));
  const sheet: EntryTailor[] = tailors
    .filter((t) => t.active || logByTailor.has(t.id))
    .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }))
    .map((t) => {
      const log = logByTailor.get(t.id);
      return {
        id: t.id,
        code: t.code,
        name: t.name,
        grade: t.grade,
        skill: t.skill,
        dailyWage: t.dailyWage,
        active: t.active,
        color: colors.get(t.id) ?? "#98a2b3",
        log: log
          ? {
              attendance: log.attendance,
              hours: log.hours,
              overtimeHours: log.overtimeHours,
              wage: log.wage,
              remarks: log.remarks,
              enteredByName: log.enteredByName,
              lines: log.lines.map((x) => ({ sampleId: x.sampleId, pieces: x.pieces, sam: x.sam, rate: x.rate })),
            }
          : null,
      };
    });

  // Sample picker: samples at stitching first, then the other open samples, then closed ones already on this day.
  const options: EntrySampleOption[] = [];
  const seen = new Set<string>();
  const ordered = [...open].sort(
    (a, b) => Number(b.current?.key === "stitching") - Number(a.current?.key === "stitching") || a.code.localeCompare(b.code, "en", { numeric: true }),
  );
  for (const s of ordered) {
    const { sam, rate, samEstimated } = effectiveSamRate(s, s.garmentType, settings.costPerMinute);
    seen.add(s.id);
    options.push({
      id: s.id,
      code: s.code,
      styleNo: s.styleNo,
      styleName: s.styleName,
      buyerName: s.buyer.name,
      buyerColor: seriesColor(s.buyer.colorIndex),
      quantity: s.quantity,
      sam,
      rate,
      samEstimated,
      group: s.current?.key === "stitching" ? "stitching" : "open",
    });
  }
  for (const l of logs)
    for (const x of l.lines) {
      if (seen.has(x.sampleId)) continue;
      seen.add(x.sampleId);
      options.push({
        id: x.sampleId,
        code: x.sampleCode,
        styleNo: x.styleNo || "—",
        styleName: "",
        buyerName: x.buyerName || "—",
        buyerColor: seriesColor(x.buyerColorIndex),
        quantity: 0,
        sam: x.sam,
        rate: x.rate,
        samEstimated: false,
        group: "logged",
      });
    }

  return (
    <>
      <PageHeader
        eyebrow="Sample Room"
        title="Daily Production"
        subtitle="Attendance, overtime and pieces stitched per tailor, with a live check of whether each day's output pays for the wage."
        icon="ClipboardPen"
        tone="sky"
        actions={
          <>
            <ButtonLink href="/sample-room/performance" variant="secondary" size="sm">
              Performance
            </ButtonLink>
            <ButtonLink href="/sample-room/tailors" variant="secondary" size="sm">
              Tailors
            </ButtonLink>
          </>
        }
      />

      {future && (
        <p className="animate-fade-in mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-sm font-medium text-amber-800">
          <CalendarClock className="size-4 shrink-0" aria-hidden />
          {formatDate(requested)} is in the future. Production can only be logged up to today, so today&apos;s sheet is shown.
        </p>
      )}

      {sheet.length === 0 ? (
        <Card>
          <EmptyState
            icon={<UserPlus />}
            title="Add your first tailor"
            description="The daily sheet lists every active sample-room tailor. Add your tailors with their grade and daily wage to start logging production."
            action={<ButtonLink href="/sample-room/tailors/new">Add a tailor</ButtonLink>}
          />
        </Card>
      ) : (
        <ProductionEntry
          key={date}
          date={date}
          today={today}
          workdayHours={settings.workdayHours}
          costPerMinute={settings.costPerMinute}
          tailors={sheet}
          samples={options}
          action={saveProduction}
          removeAction={removeProductionLog}
        />
      )}
    </>
  );
}
