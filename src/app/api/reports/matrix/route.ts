import { NextResponse } from "next/server";
import { getProfile } from "@/lib/auth";
import { isValidDateKey } from "@/lib/date";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_GROUP_BY = new Set(["day", "week", "month"]);

export async function GET(request: Request) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (profile.role !== "super_admin") {
    return NextResponse.json({ error: "Access Denied" }, { status: 403 });
  }

  const supabase = await createClient();
  const searchParams = new URL(request.url).searchParams;

  let from = (searchParams.get("from") ?? "").trim();
  let to = (searchParams.get("to") ?? "").trim();
  const groupBy = (searchParams.get("group_by") ?? "day").trim();

  if (!isValidDateKey(from) || !isValidDateKey(to)) {
    return NextResponse.json(
      { error: "Parameter tanggal from/to tidak valid" },
      { status: 400 },
    );
  }
  if (!ALLOWED_GROUP_BY.has(groupBy)) {
    return NextResponse.json(
      { error: "Parameter group_by tidak valid" },
      { status: 400 },
    );
  }
  if (from > to) {
    [from, to] = [to, from];
  }

  const { data, error } = await supabase.rpc("get_revenue_matrix", {
    p_from: from,
    p_to: to,
    p_group_by: groupBy,
    p_outlet: null,
    p_merchant: null,
  });

  if (error) {
    console.error("Matrix API Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data, {
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
