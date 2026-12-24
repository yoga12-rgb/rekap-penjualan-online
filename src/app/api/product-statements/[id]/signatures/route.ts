import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const UuidSchema = z.string().uuid();

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "ID surat tidak valid" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_statements")
    .select("id, cashier_signature_data, spv_signature_data")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json(
      { error: "Surat pernyataan tidak ditemukan" },
      { status: 404 },
    );
  }

  const version = new URL(req.url).searchParams.get("v");
  return NextResponse.json(
    {
      cashier_signature_data: data.cashier_signature_data ?? null,
      spv_signature_data: data.spv_signature_data ?? null,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": version ? "private, max-age=3600" : "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
