// Sample order list (server-safe): a table on wide screens, cards on phones.
import Link from "next/link";
import { ChevronRight, MapPin } from "lucide-react";
import { Table, Td, Th, trHover } from "@/components/ui/primitives";
import { cn, diffDays, formatDateShort, relativeDays } from "@/lib/format";
import type { OrderView } from "@/lib/types";
import { BuyerTag, CategoryBadge, OrderProgress, OrderStateBadge, StageHealthBadge } from "./badges";

function Status({ o }: { o: OrderView }) {
  return o.health && o.state === "development" ? <StageHealthBadge health={o.health} /> : <OrderStateBadge state={o.state} />;
}

function Where({ o, today }: { o: OrderView; today: string }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 truncate text-[13px] font-medium text-ink-800">
        <MapPin className="size-3.5 shrink-0 text-ink-400" aria-hidden />
        <span className="truncate">{o.location}</span>
      </p>
      {o.nextDue && (
        <p className={cn("mt-0.5 truncate text-[11px]", o.nextDue.date < today ? "font-semibold text-rose-600" : "text-ink-400")}>
          {o.nextDue.name} due {relativeDays(diffDays(today, o.nextDue.date))}
        </p>
      )}
    </div>
  );
}

export function OrdersTable({
  orders,
  today,
  showBuyer = true,
  showMerchandiser = true,
}: {
  orders: OrderView[];
  today: string;
  showBuyer?: boolean;
  showMerchandiser?: boolean;
}) {
  return (
    <>
      {/* Phones */}
      <ul className="divide-y divide-ink-100 md:hidden">
        {orders.map((o) => (
          <li key={o.id}>
            <Link href={`/sample-orders/${o.id}`} className="block px-4 py-3.5 hover:bg-brand/[0.035]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-[11px] font-bold text-brand">{o.code}</p>
                  <p className="truncate font-semibold text-ink-900">{o.name}</p>
                  {showBuyer && <BuyerTag buyer={o.buyer} className="mt-0.5 text-[12px]" />}
                </div>
                <Status o={o} />
              </div>
              <div className="mt-2.5 grid grid-cols-2 items-end gap-3">
                <Where o={o} today={today} />
                <OrderProgress progress={o.progress} health={o.health} done={o.doneCount} total={o.totalCount} />
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {/* Tablets and up */}
      <Table className="hidden md:block">
        <thead>
          <tr>
            <Th>Sample order</Th>
            {showBuyer && <Th>Buyer</Th>}
            <Th>Category</Th>
            <Th>Current stage</Th>
            <Th>Progress</Th>
            <Th>Status</Th>
            <Th>Delivery</Th>
            {showMerchandiser && <Th>Merchandiser</Th>}
            <Th className="w-8" />
          </tr>
        </thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id} className={cn(trHover, "group")}>
              <Td className="max-w-[260px]">
                <Link href={`/sample-orders/${o.id}`} className="block min-w-0 outline-none focus-visible:underline">
                  <span className="font-mono text-[11px] font-bold text-brand">{o.code}</span>
                  {o.ioNumber && <span className="ml-2 font-mono text-[11px] text-ink-400">IO {o.ioNumber}</span>}
                  <span className="block truncate font-semibold text-ink-900 group-hover:text-brand">{o.name}</span>
                  {(o.style || o.color) && <span className="block truncate text-[11px] text-ink-400">{[o.style, o.color].filter(Boolean).join(" · ")}</span>}
                </Link>
              </Td>
              {showBuyer && (
                <Td className="max-w-[180px]">
                  <BuyerTag buyer={o.buyer} />
                </Td>
              )}
              <Td>
                <CategoryBadge category={o.category} quantity={o.quantity} />
              </Td>
              <Td className="max-w-[220px]">
                <Where o={o} today={today} />
              </Td>
              <Td>
                <OrderProgress progress={o.progress} health={o.health} done={o.doneCount} total={o.totalCount} />
              </Td>
              <Td>
                <Status o={o} />
              </Td>
              <Td className="font-mono text-[12px] whitespace-nowrap">{o.deliveryDate ? formatDateShort(o.deliveryDate) : "—"}</Td>
              {showMerchandiser && <Td className="text-[13px] whitespace-nowrap">{o.merchandiser?.name ?? "—"}</Td>}
              <Td>
                <Link href={`/sample-orders/${o.id}`} aria-label={`Open ${o.code}`} className="grid size-7 place-items-center rounded-lg text-ink-300 group-hover:text-brand">
                  <ChevronRight className="size-4" />
                </Link>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
