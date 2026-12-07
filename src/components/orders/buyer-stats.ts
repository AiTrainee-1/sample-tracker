import type { OrderView } from "@/lib/types";

export type BuyerStats = { total: number; pending: number; converted: number; rejected: number; cancelled: number; overdue: number; rate: number | null };

/** Sample-order roll-up for one buyer (pending = still in development or waiting for the buyer). */
export function buyerStats(orders: OrderView[]): BuyerStats {
  const count = (fn: (o: OrderView) => boolean) => orders.filter(fn).length;
  const converted = count((o) => o.state === "converted");
  const rejected = count((o) => o.state === "rejected");
  return {
    total: orders.length,
    pending: count((o) => o.state === "development" || o.state === "awaiting" || o.state === "responded"),
    converted,
    rejected,
    cancelled: count((o) => o.state === "cancelled"),
    overdue: orders.reduce((n, o) => n + o.overdueCount, 0),
    rate: converted + rejected ? converted / (converted + rejected) : null,
  };
}
