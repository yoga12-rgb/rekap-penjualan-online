import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { decryptSecret } from "@/lib/secretCrypto";
import { createClient } from "@/lib/supabase/server";

const RequestSchema = z.object({
  accountId: z.string().uuid("ID akun merchant tidak valid"),
});

export async function POST(req: Request) {
  const profile = await getProfile();
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (profile.role !== "super_admin" && profile.role !== "kasir") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Body JSON tidak valid" },
      { status: 400 },
    );
  }

  const parsed = RequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Payload tidak valid" },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("outlet_merchant_accounts")
    .select("id, outlet_id, account_password_encrypted")
    .eq("id", parsed.data.accountId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!row) {
    return NextResponse.json(
      { error: "Akun merchant tidak ditemukan" },
      { status: 404 },
    );
  }

  if (profile.role === "kasir" && row.outlet_id !== profile.outlet_id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let password: string | null = null;
  try {
    password = decryptSecret(row.account_password_encrypted);
  } catch {
    return NextResponse.json(
      { error: "Gagal mendekripsi password tersimpan" },
      { status: 500 },
    );
  }

  return NextResponse.json(
    { password },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        Pragma: "no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
