"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile } from "@/lib/auth";
import { encryptSecret } from "@/lib/secretCrypto";
import { createClient } from "@/lib/supabase/server";
import {
  MAX_GEOFENCE_RADIUS_M,
  MIN_GEOFENCE_RADIUS_M,
  normalizeHttpUrl,
} from "./outletAdminUtils";

const UuidSchema = z.string().uuid();

const NullableText = (max: number) =>
  z
    .string()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => {
      const trimmed = (v ?? "").trim();
      return trimmed ? trimmed : null;
    });

const OutletProfileSchema = z
  .object({
    outlet_id: z.string().uuid("ID outlet tidak valid"),
    address: NullableText(500),
    city: NullableText(120),
    postal_code: NullableText(20),
    google_maps_url: z.string().max(1000).optional().nullable(),
    latitude: z
      .union([z.number(), z.string(), z.null(), z.undefined()])
      .transform((v) => {
        if (v === null || v === undefined || v === "") return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : Number.NaN;
      })
      .refine((v) => v === null || (v >= -90 && v <= 90), {
        message: "Latitude harus antara -90 dan 90",
      }),
    longitude: z
      .union([z.number(), z.string(), z.null(), z.undefined()])
      .transform((v) => {
        if (v === null || v === undefined || v === "") return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : Number.NaN;
      })
      .refine((v) => v === null || (v >= -180 && v <= 180), {
        message: "Longitude harus antara -180 dan 180",
      }),
    geofence_radius_m: z.coerce
      .number()
      .int("Radius geofence harus bilangan bulat")
      .min(
        MIN_GEOFENCE_RADIUS_M,
        `Radius geofence minimal ${MIN_GEOFENCE_RADIUS_M} meter`,
      )
      .max(
        MAX_GEOFENCE_RADIUS_M,
        `Radius geofence maksimal ${MAX_GEOFENCE_RADIUS_M} meter`,
      )
      .default(100),
    notes: NullableText(1000),
  })
  .refine(
    (d) =>
      (d.latitude === null && d.longitude === null) ||
      (d.latitude !== null && d.longitude !== null),
    {
      message: "Latitude dan longitude harus diisi berpasangan",
    },
  );

const MerchantAccountSchema = z.object({
  id: z.string().uuid().optional(),
  outlet_id: z.string().uuid("ID outlet tidak valid"),
  food_merchant_id: z.string().uuid("Merchant wajib dipilih"),
  merchant_store_name: z
    .string()
    .trim()
    .min(1, "Nama toko di merchant wajib diisi")
    .max(160, "Nama toko terlalu panjang"),
  merchant_store_id: NullableText(120),
  account_email: NullableText(160),
  account_password: z.string().max(300).optional().nullable(),
  clear_password: z.boolean().optional().default(false),
  registered_phone: NullableText(50),
  owner_name: NullableText(120),
  bank_name: NullableText(100),
  bank_account_number: NullableText(60),
  bank_account_holder: NullableText(120),
  store_url: z.string().max(1000).optional().nullable(),
  status: z
    .enum(["active", "pending", "suspended", "inactive"])
    .default("active"),
  notes: NullableText(1000),
});

function canAccessOutlet(
  profile: { role: string; outlet_id: string | null },
  targetOutletId: string,
): boolean {
  if (profile.role === "super_admin") return true;
  return (
    profile.role === "kasir" &&
    Boolean(profile.outlet_id) &&
    profile.outlet_id === targetOutletId
  );
}

export async function saveOutletProfile(rawPayload: unknown) {
  const profile = await requireProfile();
  const parsed = OutletProfileSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data alamat outlet tidak valid",
    };
  }

  const data = parsed.data;
  if (!canAccessOutlet(profile, data.outlet_id)) {
    return { error: "Anda tidak memiliki akses untuk mengubah outlet ini" };
  }

  const urlCheck = normalizeHttpUrl(data.google_maps_url);
  if ("error" in urlCheck) {
    return { error: `Link Google Maps tidak valid: ${urlCheck.error}` };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("outlet_profiles").upsert(
    {
      outlet_id: data.outlet_id,
      address: data.address,
      city: data.city,
      postal_code: data.postal_code,
      google_maps_url: urlCheck.url || null,
      latitude: data.latitude,
      longitude: data.longitude,
      geofence_radius_m: data.geofence_radius_m,
      notes: data.notes,
      updated_by: profile.id,
    },
    { onConflict: "outlet_id" },
  );

  if (error) return { error: error.message };
  revalidatePath("/outlet-admin");
  return { ok: true as const };
}

export async function saveMerchantAccount(rawPayload: unknown) {
  const profile = await requireProfile();
  const parsed = MerchantAccountSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data akun merchant tidak valid",
    };
  }

  const data = parsed.data;
  if (!canAccessOutlet(profile, data.outlet_id)) {
    return { error: "Anda tidak memiliki akses untuk outlet ini" };
  }

  const urlCheck = normalizeHttpUrl(data.store_url);
  if ("error" in urlCheck) {
    return { error: `Link toko tidak valid: ${urlCheck.error}` };
  }

  const rawPassword = data.account_password ?? "";
  let encryptedPassword: string | null | undefined = undefined;
  if (data.clear_password) {
    encryptedPassword = null;
  } else if (rawPassword !== "") {
    try {
      encryptedPassword = encryptSecret(rawPassword);
    } catch (err) {
      return {
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengenkripsi password akun",
      };
    }
  }

  const supabase = await createClient();

  if (data.id) {
    const updatePayload: Record<string, unknown> = {
      outlet_id: data.outlet_id,
      food_merchant_id: data.food_merchant_id,
      merchant_store_name: data.merchant_store_name,
      merchant_store_id: data.merchant_store_id,
      account_email: data.account_email,
      registered_phone: data.registered_phone,
      owner_name: data.owner_name,
      bank_name: data.bank_name,
      bank_account_number: data.bank_account_number,
      bank_account_holder: data.bank_account_holder,
      store_url: urlCheck.url || null,
      status: data.status,
      notes: data.notes,
      updated_by: profile.id,
    };
    if (encryptedPassword !== undefined) {
      updatePayload.account_password_encrypted = encryptedPassword;
    }

    let query = supabase
      .from("outlet_merchant_accounts")
      .update(updatePayload)
      .eq("id", data.id);

    if (profile.role === "kasir") {
      query = query.eq("outlet_id", profile.outlet_id ?? "");
    }

    const { error } = await query;
    if (error) return { error: error.message };
  } else {
    const { error } = await supabase.from("outlet_merchant_accounts").insert({
      outlet_id: data.outlet_id,
      food_merchant_id: data.food_merchant_id,
      merchant_store_name: data.merchant_store_name,
      merchant_store_id: data.merchant_store_id,
      account_email: data.account_email,
      account_password_encrypted: encryptedPassword ?? null,
      registered_phone: data.registered_phone,
      owner_name: data.owner_name,
      bank_name: data.bank_name,
      bank_account_number: data.bank_account_number,
      bank_account_holder: data.bank_account_holder,
      store_url: urlCheck.url || null,
      status: data.status,
      notes: data.notes,
      created_by: profile.id,
      updated_by: profile.id,
    });
    if (error) return { error: error.message };
  }

  revalidatePath("/outlet-admin");
  return { ok: true as const };
}

export async function deleteMerchantAccount(id: string) {
  const profile = await requireProfile();
  const parsedId = UuidSchema.safeParse(id);
  if (!parsedId.success) {
    return { error: "ID akun merchant tidak valid" };
  }

  if (profile.role !== "super_admin" && !profile.outlet_id) {
    return { error: "Outlet belum ditentukan untuk akun kasir ini" };
  }

  const supabase = await createClient();
  let query = supabase
    .from("outlet_merchant_accounts")
    .delete()
    .eq("id", parsedId.data);

  if (profile.role === "kasir") {
    query = query.eq("outlet_id", profile.outlet_id ?? "");
  }

  const { error } = await query;
  if (error) return { error: error.message };

  revalidatePath("/outlet-admin");
  return { ok: true as const };
}
