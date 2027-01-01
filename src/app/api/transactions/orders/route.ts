import { NextResponse } from "next/server";
import { getProfile } from "@/lib/auth";
import { isInventoryEnabledForProfile } from "@/lib/inventoryAccess";
import { createClient } from "@/lib/supabase/server";
import {
  isValidDateKey,
  todayWIBKey,
  daysAgoWIBKey,
} from "@/lib/date";
import { uuidParam } from "@/lib/utils";
import { EMPTY_TRANSACTION_ORDER_PAGE } from "@/app/(app)/transactions/transactionData";

const MAX_LIMIT = 48;

function boundedInteger(value: string | null, fallback: number, max: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.trunc(parsed), 0), max);
}

function sanitizeSearchTerm(value: string | null) {
  return (value ?? "").trim().slice(0, 100);
}

export async function GET(request: Request) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const inventoryEnabled = await isInventoryEnabledForProfile(profile);
  const supabase = await createClient();
  const searchParams = new URL(request.url).searchParams;

  const rawFrom = searchParams.get("from") ?? "";
  const rawTo = searchParams.get("to") ?? "";
  let from = isValidDateKey(rawFrom) ? rawFrom : daysAgoWIBKey(6);
  let to = isValidDateKey(rawTo) ? rawTo : todayWIBKey();
  if (from > to) [from, to] = [to, from];

  const outlet =
    profile.role === "super_admin"
      ? uuidParam(searchParams.get("outlet") ?? "")
      : "";
  const merchant = uuidParam(searchParams.get("merchant") ?? "");
  const variant = uuidParam(searchParams.get("variant") ?? "");
  const q = sanitizeSearchTerm(searchParams.get("q"));
  const is_fake = searchParams.get("is_fake") || "all";
  const offset = boundedInteger(searchParams.get("offset"), 0, 1000000);
  const limit = boundedInteger(searchParams.get("limit"), 12, MAX_LIMIT);

  const { data, error } = await (supabase as any).rpc(
    "get_transaction_order_page",
    {
      p_from: from,
      p_to: to,
      p_outlet: outlet || null,
      p_merchant: merchant || null,
      p_variant: variant || null,
      p_q: q || null,
      p_offset: offset,
      p_limit: limit,
      p_is_fake: is_fake,
    },
  );

  if (error) {
    return NextResponse.json(
      { ...EMPTY_TRANSACTION_ORDER_PAGE, error: error.message },
      { status: 500 },
    );
  }

  const payload = (data ?? EMPTY_TRANSACTION_ORDER_PAGE) as {
    groups?: Array<{ order_id?: string }>;
    nextOffset?: number;
    hasMore?: boolean;
  };
  const orderIds = Array.isArray(payload.groups)
    ? payload.groups
        .map((g) => (g.order_id ? String(g.order_id) : ""))
        .filter(Boolean)
    : [];
  const syncMap: Record<
    string,
    {
      order_id: string;
      status: string;
      inv_sale_id: string | null;
      missing_items: unknown[];
    }
  > = {};
  if (inventoryEnabled && orderIds.length > 0) {
    const { data: syncRows } = await supabase
      .from("inv_order_sync_status")
      .select("order_id,status,inv_sale_id,missing_items")
      .in("order_id", orderIds);
    for (const row of (syncRows ?? []) as Array<Record<string, unknown>>) {
      const oid = String(row.order_id);
      syncMap[oid] = {
        order_id: oid,
        status: String(row.status),
        inv_sale_id: row.inv_sale_id ? String(row.inv_sale_id) : null,
        missing_items: Array.isArray(row.missing_items) ? row.missing_items : [],
      };
    }
  }

  return NextResponse.json({ ...payload, syncMap });
}
