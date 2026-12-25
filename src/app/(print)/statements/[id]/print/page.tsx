import { notFound } from "next/navigation";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ProductStatement } from "@/app/(app)/statements/statementData";
import { PrintStatementClient } from "./PrintStatementClient";

export const dynamic = "force-dynamic";

const UuidSchema = z.string().uuid();

export default async function PrintStatementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ id }] = await Promise.all([params, requireProfile()]);
  if (!UuidSchema.safeParse(id).success) {
    notFound();
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_statements")
    .select(
      "id,statement_number,outlet_id,statement_date,cashier_name,division,category_id,description,status,cashier_signature_data,cashier_signed_at,spv_user_id,spv_name,spv_signature_data,spv_signed_at,spv_notes,google_review_url,google_review_snapshot,created_by,created_at,updated_at,outlets(name),product_statement_categories(name,color),product_statement_items(id,statement_id,product_variant_id,product_name,qty,sort_order),product_statement_photos(id,statement_id,file_name,mime_type,file_size,caption,created_at)",
    )
    .eq("id", id)
    .maybeSingle();

  if (error || !data) {
    notFound();
  }

  return (
    <PrintStatementClient statement={data as unknown as ProductStatement} />
  );
}
