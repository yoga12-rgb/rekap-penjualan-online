"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile, type Profile } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const BUCKET_NAME = "merchant-campaign-screenshots";
const UuidSchema = z.string().uuid();

const NullableDateSchema = z
  .union([
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal tidak valid"),
    z.literal(""),
    z.null(),
    z.undefined(),
  ])
  .transform((val) => (val ? val : null));

const CampaignPayloadSchema = z
  .object({
    outlet_id: z.string().uuid("Outlet wajib dipilih"),
    food_merchant_id: z.string().uuid("Merchant wajib dipilih"),
    entry_type: z.enum(["active_campaign", "platform_offer"]),
    title: z
      .string()
      .trim()
      .min(2, "Judul minimal 2 karakter")
      .max(160, "Judul maksimal 160 karakter"),
    promo_category: z.enum([
      "discount",
      "free_delivery",
      "flash_sale",
      "ads",
      "voucher",
      "other",
    ]),
    promo_scheme: z.string().trim().max(300).optional().nullable(),
    start_date: NullableDateSchema,
    end_date: NullableDateSchema,
    offer_deadline: NullableDateSchema,
    status: z.enum([
      "active",
      "scheduled",
      "paused",
      "ended",
      "available",
      "joined",
      "missed",
    ]),
    notes: z.string().trim().max(1000).optional().nullable(),
  })
  .superRefine((val, ctx) => {
    const validStatuses =
      val.entry_type === "active_campaign"
        ? ["active", "scheduled", "paused", "ended"]
        : ["available", "joined", "missed"];
    if (!validStatuses.includes(val.status)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Status tidak sesuai dengan jenis data",
        path: ["status"],
      });
    }
    if (val.start_date && val.end_date && val.start_date > val.end_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Tanggal mulai tidak boleh lebih besar dari tanggal berakhir",
        path: ["end_date"],
      });
    }
  });

export type CampaignActionInput = {
  outlet_id: string;
  food_merchant_id: string;
  entry_type: "active_campaign" | "platform_offer";
  title: string;
  promo_category:
    | "discount"
    | "free_delivery"
    | "flash_sale"
    | "ads"
    | "voucher"
    | "other";
  promo_scheme?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  offer_deadline?: string | null;
  status:
    | "active"
    | "scheduled"
    | "paused"
    | "ended"
    | "available"
    | "joined"
    | "missed";
  notes?: string | null;
};

function sanitizeCampaignInput(input: CampaignActionInput, profile: Profile) {
  const outletId =
    profile.role === "kasir" ? (profile.outlet_id ?? "") : input.outlet_id;
  if (profile.role === "kasir" && !outletId) {
    return { error: "Profil kasir belum diassign ke outlet" } as const;
  }

  const parsed = CampaignPayloadSchema.safeParse({
    ...input,
    outlet_id: outletId,
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data campaign tidak valid",
    } as const;
  }

  const d = parsed.data;
  return {
    data: {
      outlet_id: d.outlet_id,
      food_merchant_id: d.food_merchant_id,
      entry_type: d.entry_type,
      title: d.title,
      promo_category: d.promo_category,
      promo_scheme: d.promo_scheme?.trim() || null,
      start_date: d.entry_type === "active_campaign" ? d.start_date : null,
      end_date: d.entry_type === "active_campaign" ? d.end_date : null,
      offer_deadline:
        d.entry_type === "platform_offer" ? d.offer_deadline : null,
      status: d.status,
      notes: d.notes?.trim() || null,
    },
  } as const;
}

export async function createMerchantCampaign(input: CampaignActionInput) {
  const profile = await requireProfile();
  const payload = sanitizeCampaignInput(input, profile);
  if ("error" in payload) return { error: payload.error };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("merchant_campaigns")
    .insert({
      ...payload.data,
      created_by: profile.id,
      updated_by: profile.id,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  revalidatePath("/ad-costs");
  return { ok: true, id: data.id as string };
}

export async function updateMerchantCampaign(
  id: string,
  input: CampaignActionInput,
) {
  const profile = await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID campaign tidak valid" };
  }
  const payload = sanitizeCampaignInput(input, profile);
  if ("error" in payload) return { error: payload.error };

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("merchant_campaigns")
    .select("id, outlet_id, entry_type")
    .eq("id", id)
    .maybeSingle();

  if (readError) return { error: readError.message };
  if (!existing) return { error: "Data campaign tidak ditemukan" };
  if (existing.entry_type !== payload.data.entry_type) {
    return { error: "Jenis data tidak dapat diubah" };
  }

  const { data: updated, error } = await supabase
    .from("merchant_campaigns")
    .update({
      ...payload.data,
      updated_by: profile.id,
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!updated) {
    return { error: "Data campaign tidak ditemukan atau tidak memiliki akses" };
  }

  if (
    profile.role === "super_admin" &&
    existing.outlet_id !== payload.data.outlet_id
  ) {
    const admin = createAdminClient();
    const { error: syncError } = await admin
      .from("merchant_campaign_screenshots")
      .update({ outlet_id: payload.data.outlet_id })
      .eq("campaign_id", id);
    if (syncError) {
      return {
        error: `Campaign diperbarui, namun sinkronisasi outlet screenshot gagal: ${syncError.message}`,
      };
    }
  }

  revalidatePath("/ad-costs");
  return { ok: true };
}

export async function updateMerchantCampaignStatus(
  id: string,
  status: CampaignActionInput["status"],
) {
  const profile = await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID campaign tidak valid" };
  }

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("merchant_campaigns")
    .select("id, entry_type")
    .eq("id", id)
    .maybeSingle();

  if (readError) return { error: readError.message };
  if (!existing) return { error: "Data campaign tidak ditemukan" };

  const allowed =
    existing.entry_type === "active_campaign"
      ? ["active", "scheduled", "paused", "ended"]
      : ["available", "joined", "missed"];
  if (!allowed.includes(status)) {
    return { error: "Status tidak sesuai dengan jenis data" };
  }

  const { data: updated, error } = await supabase
    .from("merchant_campaigns")
    .update({ status, updated_by: profile.id })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!updated) return { error: "Data campaign tidak ditemukan" };

  revalidatePath("/ad-costs");
  return { ok: true };
}

export async function deleteMerchantCampaign(id: string) {
  await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID campaign tidak valid" };
  }

  const supabase = await createClient();
  const { data: photos, error: photosError } = await supabase
    .from("merchant_campaign_screenshots")
    .select("storage_path")
    .eq("campaign_id", id);

  if (photosError) return { error: photosError.message };

  const paths = (photos ?? [])
    .map((p) => String(p.storage_path ?? ""))
    .filter(Boolean);

  const { data: deleted, error } = await supabase
    .from("merchant_campaigns")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!deleted) return { error: "Data campaign tidak ditemukan" };

  if (paths.length > 0) {
    const admin = createAdminClient();
    await admin.storage.from(BUCKET_NAME).remove(paths).catch(() => {});
  }

  revalidatePath("/ad-costs");
  return { ok: true };
}

export async function deleteCampaignScreenshot(photoId: string) {
  await requireProfile();
  if (!UuidSchema.safeParse(photoId).success) {
    return { error: "ID screenshot tidak valid" };
  }

  const supabase = await createClient();
  const { data: photo, error: readError } = await supabase
    .from("merchant_campaign_screenshots")
    .select("id, storage_path")
    .eq("id", photoId)
    .maybeSingle();

  if (readError) return { error: readError.message };
  if (!photo) return { error: "Screenshot tidak ditemukan" };

  const { error: delError } = await supabase
    .from("merchant_campaign_screenshots")
    .delete()
    .eq("id", photoId);

  if (delError) return { error: delError.message };

  if (photo.storage_path) {
    const admin = createAdminClient();
    await admin.storage
      .from(BUCKET_NAME)
      .remove([photo.storage_path])
      .catch(() => {});
  }

  revalidatePath("/ad-costs");
  return { ok: true };
}
