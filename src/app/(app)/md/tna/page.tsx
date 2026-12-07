import type { Metadata } from "next";
import { TNA_SCOPES, type TnaScope } from "@/components/md/tna/model";
import { TnaBoard } from "@/components/md/tna/tna-board";
import { requirePermission } from "@/lib/dal";
import { loadTnaSheet } from "@/lib/server/tna-sheet";
import { firstParam } from "@/lib/validations";

export const metadata: Metadata = { title: "TNA" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function TnaPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("monitor");
  const sp = await searchParams;
  const scopeParam = firstParam(sp.scope);
  const { data, buyers, merchandisers } = await loadTnaSheet();

  return (
    <TnaBoard
      data={data}
      buyers={buyers}
      merchandisers={merchandisers}
      initial={{
        scope: TNA_SCOPES.some((t) => t.value === scopeParam) ? (scopeParam as TnaScope) : null,
        buyer: firstParam(sp.buyer) ?? "",
        merch: firstParam(sp.merch) ?? "",
        q: firstParam(sp.q) ?? "",
      }}
    />
  );
}
