"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireProfile, type Profile } from "@/lib/auth";
import { isoToWIBDateKey, wibLocalToIso } from "@/lib/date";
import { normalizeNameKey } from "@/app/(app)/statements/statementData";
import { createClient } from "@/lib/supabase/server";
import { parseDiscountAmount } from "./bundlingData";

const UuidSchema = z.string().uuid("ID tidak valid");

const PackageSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama paket minimal 2 karakter")
    .max(120, "Nama paket maksimal 120 karakter"),
  description: z
    .string()
    .trim()
    .max(200, "Keterangan maksimal 200 karakter")
    .optional(),
  discount_raw: z.string().trim().min(1, "Nominal potongan wajib diisi"),
  sort_order: z.coerce
    .number()
    .int("Urutan harus bilangan bulat")
    .min(0, "Urutan minimal 0")
    .max(9999, "Urutan terlalu besar")
    .default(0),
});

const CashierSchema = z.object({
  outlet_id: z.string().uuid("Outlet wajib dipilih"),
  name: z
    .string()
    .trim()
    .min(2, "Nama kasir minimal 2 karakter")
    .max(80, "Nama kasir maksimal 80 karakter"),
  profile_id: z.string().uuid("Akun login tidak valid").optional().or(z.literal("")),
});

const SaleSchema = z.object({
  outlet_id: z.string().uuid("Outlet wajib dipilih"),
  cashier_id: z.string().uuid("Nama kasir wajib dipilih"),
  package_id: z.string().uuid("Paket bundling wajib dipilih"),
  qty: z.coerce
    .number()
    .int("Jumlah paket harus bilangan bulat")
    .min(1, "Jumlah paket minimal 1")
    .max(999, "Jumlah paket maksimal 999"),
  note: z.string().trim().max(300, "Catatan maksimal 300 karakter").optional(),
  sold_at: z.string().trim().optional(),
});

function resolveOutletRaw(formData: FormData, profile: Profile) {
  if (profile.role === "kasir") {
    if (!profile.outlet_id) {
      return { error: "Profil kasir belum diassign ke outlet" } as const;
    }
    return { outletId: profile.outlet_id } as const;
  }
  const raw = String(formData.get("outlet_id") ?? "").trim();
  const parsed = z.string().uuid("Outlet wajib dipilih").safeParse(raw);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Outlet wajib dipilih",
    } as const;
  }
  return { outletId: parsed.data } as const;
}

function parseSoldAt(raw?: string) {
  const value = raw?.trim();
  if (!value) {
    const iso = new Date().toISOString();
    return { iso, dateKey: isoToWIBDateKey(iso) } as const;
  }
  const iso = wibLocalToIso(value);
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { error: "Format tanggal & jam transaksi tidak valid" } as const;
  }
  const normalizedIso = parsed.toISOString();
  return {
    iso: normalizedIso,
    dateKey: isoToWIBDateKey(normalizedIso),
  } as const;
}

export async function createBundlingPackage(formData: FormData) {
  await requireAdmin();

  const parsed = PackageSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    discount_raw: String(formData.get("discount_amount") ?? ""),
    sort_order: formData.get("sort_order") || 0,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data paket tidak valid" };
  }

  const discountAmount = parseDiscountAmount(parsed.data.discount_raw);
  const supabase = await createClient();
  const { error } = await supabase.from("bundling_packages").insert({
    name: parsed.data.name,
    description: parsed.data.description || null,
    discount_amount: discountAmount,
    sort_order: parsed.data.sort_order,
  });

  if (error) {
    if (error.code === "23505") {
      return { error: "Nama paket bundling ini sudah ada" };
    }
    return { error: error.message };
  }

  revalidatePath("/bundling");
  return { ok: true };
}

export async function updateBundlingPackage(id: string, formData: FormData) {
  await requireAdmin();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID paket bundling tidak valid" };
  }

  const parsed = PackageSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    discount_raw: String(formData.get("discount_amount") ?? ""),
    sort_order: formData.get("sort_order") || 0,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data paket tidak valid" };
  }

  const discountAmount = parseDiscountAmount(parsed.data.discount_raw);
  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("bundling_packages")
    .select("id, is_active")
    .eq("id", id)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!existing) return { error: "Paket bundling tidak ditemukan" };

  const rawActive = formData.get("is_active");
  const isActive =
    rawActive === null ? existing.is_active : String(rawActive) === "true";

  const { error } = await supabase
    .from("bundling_packages")
    .update({
      name: parsed.data.name,
      description: parsed.data.description || null,
      discount_amount: discountAmount,
      sort_order: parsed.data.sort_order,
      is_active: isActive,
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return { error: "Nama paket bundling ini sudah ada" };
    }
    return { error: error.message };
  }

  revalidatePath("/bundling");
  return { ok: true };
}

export async function toggleBundlingPackageActive(
  id: string,
  isActive: boolean,
) {
  await requireAdmin();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID paket bundling tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("bundling_packages")
    .update({ is_active: isActive })
    .eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/bundling");
  return { ok: true };
}

export async function deleteBundlingPackage(id: string) {
  await requireAdmin();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID paket bundling tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("bundling_packages")
    .delete()
    .eq("id", id);
  if (error) {
    if (error.code === "23503") {
      return {
        error:
          "Paket sudah memiliki riwayat penjualan. Nonaktifkan saja agar data laporan tetap aman.",
      };
    }
    return { error: error.message };
  }

  revalidatePath("/bundling");
  return { ok: true };
}

export async function createBundlingCashier(formData: FormData) {
  const profile = await requireProfile();
  const outletRes = resolveOutletRaw(formData, profile);
  if ("error" in outletRes) return { error: outletRes.error };

  const parsed = CashierSchema.safeParse({
    outlet_id: outletRes.outletId,
    name: String(formData.get("name") ?? ""),
    profile_id: String(formData.get("profile_id") ?? ""),
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data kasir tidak valid",
    };
  }

  const supabase = await createClient();
  let linkedEditorId: string | null = null;
  try {
    const { data: outletEditors } = await supabase
      .from("tiktok_editors")
      .select("id, name")
      .eq("outlet_id", parsed.data.outlet_id);
    const targetKey = normalizeNameKey(parsed.data.name);
    const matchedEditor = (
      (outletEditors ?? []) as Array<{ id: string; name: string }>
    ).find((row) => normalizeNameKey(row.name ?? "") === targetKey);
    if (matchedEditor) {
      const { data: existingLink } = await supabase
        .from("bundling_cashiers")
        .select("id")
        .eq("editor_id", matchedEditor.id)
        .maybeSingle();
      if (!existingLink) {
        linkedEditorId = matchedEditor.id;
      }
    } else {
      const { data: createdEditor } = await supabase
        .from("tiktok_editors")
        .insert({
          outlet_id: parsed.data.outlet_id,
          name: parsed.data.name,
          profile_id: parsed.data.profile_id || null,
          created_by: profile.id,
        })
        .select("id")
        .single();
      if (createdEditor?.id) {
        linkedEditorId = createdEditor.id as string;
      }
    }
  } catch {
    // Non-fatal: pembuatan kasir tetap lanjut meski sinkronisasi editor gagal.
  }

  const { error } = await supabase.from("bundling_cashiers").insert({
    outlet_id: parsed.data.outlet_id,
    name: parsed.data.name,
    profile_id: parsed.data.profile_id || null,
    editor_id: linkedEditorId,
    created_by: profile.id,
  });

  if (error) {
    if (error.code === "23505") {
      return { error: "Nama kasir sudah ada di outlet ini" };
    }
    return { error: error.message };
  }

  revalidatePath("/bundling");
  revalidatePath("/tiktok");
  revalidatePath("/statements");
  return { ok: true };
}

export async function updateBundlingCashier(id: string, formData: FormData) {
  const profile = await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID kasir tidak valid" };
  }

  const outletRes = resolveOutletRaw(formData, profile);
  if ("error" in outletRes) return { error: outletRes.error };

  const parsed = CashierSchema.safeParse({
    outlet_id: outletRes.outletId,
    name: String(formData.get("name") ?? ""),
    profile_id: String(formData.get("profile_id") ?? ""),
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data kasir tidak valid",
    };
  }

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("bundling_cashiers")
    .select("id, outlet_id, is_active, profile_id")
    .eq("id", id)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!existing) return { error: "Data kasir tidak ditemukan" };

  if (existing.outlet_id !== parsed.data.outlet_id) {
    const { count, error: countError } = await supabase
      .from("bundling_sales")
      .select("id", { count: "exact", head: true })
      .eq("cashier_id", id);
    if (countError) return { error: countError.message };
    if ((count ?? 0) > 0) {
      return {
        error:
          "Outlet kasir tidak dapat diubah karena sudah memiliki riwayat penjualan bundling",
      };
    }
  }

  const rawActive = formData.get("is_active");
  const isActive =
    rawActive === null ? existing.is_active : String(rawActive) === "true";

  const { error } = await supabase
    .from("bundling_cashiers")
    .update({
      outlet_id: parsed.data.outlet_id,
      name: parsed.data.name,
      profile_id: formData.has("profile_id")
        ? parsed.data.profile_id || null
        : existing.profile_id,
      is_active: isActive,
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return { error: "Nama kasir sudah ada di outlet ini" };
    }
    return { error: error.message };
  }

  revalidatePath("/bundling");
  revalidatePath("/tiktok");
  revalidatePath("/statements");
  return { ok: true };
}

export async function toggleBundlingCashierActive(
  id: string,
  isActive: boolean,
) {
  await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID kasir tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("bundling_cashiers")
    .update({ is_active: isActive })
    .eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/bundling");
  revalidatePath("/statements");
  return { ok: true };
}

export async function deleteBundlingCashier(id: string) {
  await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID kasir tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("bundling_cashiers")
    .delete()
    .eq("id", id);
  if (error) {
    if (error.code === "23503") {
      return {
        error:
          "Kasir sudah memiliki riwayat penjualan bundling. Nonaktifkan saja agar data laporan tetap tercatat.",
      };
    }
    return { error: error.message };
  }

  revalidatePath("/bundling");
  revalidatePath("/statements");
  return { ok: true };
}

export async function importBundlingCashiers(outletId?: string) {
  const profile = await requireProfile();
  const supabase = await createClient();

  let targetOutletId: string | null = null;
  if (profile.role === "kasir") {
    if (!profile.outlet_id) {
      return { error: "Profil kasir belum diassign ke outlet" };
    }
    targetOutletId = profile.outlet_id;
  } else if (outletId) {
    if (!UuidSchema.safeParse(outletId).success) {
      return { error: "Outlet tidak valid" };
    }
    targetOutletId = outletId;
  }

  let editorsQuery = supabase
    .from("tiktok_editors")
    .select("id, outlet_id, name, profile_id")
    .eq("is_active", true);

  let profilesQuery = supabase
    .from("profiles")
    .select("id, full_name, outlet_id, role")
    .eq("role", "kasir")
    .not("outlet_id", "is", null);

  let existingQuery = supabase
    .from("bundling_cashiers")
    .select("outlet_id, name, profile_id, editor_id");

  if (targetOutletId) {
    editorsQuery = editorsQuery.eq("outlet_id", targetOutletId);
    profilesQuery = profilesQuery.eq("outlet_id", targetOutletId);
    existingQuery = existingQuery.eq("outlet_id", targetOutletId);
  }

  const [
    { data: editors, error: editorsError },
    { data: candidateProfiles, error: profilesError },
    { data: existingCashiers, error: existingError },
  ] = await Promise.all([editorsQuery, profilesQuery, existingQuery]);

  if (editorsError) return { error: editorsError.message };
  if (profilesError) return { error: profilesError.message };
  if (existingError) return { error: existingError.message };

  const existingEditorIds = new Set(
    (existingCashiers ?? [])
      .map((item) => item.editor_id)
      .filter((value): value is string => Boolean(value)),
  );
  const existingProfileIds = new Set(
    (existingCashiers ?? [])
      .map((item) => item.profile_id)
      .filter((value): value is string => Boolean(value)),
  );
  const existingNames = new Set(
    (existingCashiers ?? []).map(
      (item) => `${item.outlet_id}:${item.name.trim().toLowerCase()}`,
    ),
  );

  const toInsert: Array<{
    outlet_id: string;
    name: string;
    profile_id: string | null;
    editor_id: string | null;
    created_by: string;
  }> = [];

  for (const ed of editors ?? []) {
    const name = ed.name.trim();
    if (!name || !ed.outlet_id) continue;
    const nameKey = `${ed.outlet_id}:${name.toLowerCase()}`;
    if (
      existingEditorIds.has(ed.id) ||
      (ed.profile_id && existingProfileIds.has(ed.profile_id)) ||
      existingNames.has(nameKey)
    ) {
      continue;
    }
    existingEditorIds.add(ed.id);
    if (ed.profile_id) existingProfileIds.add(ed.profile_id);
    existingNames.add(nameKey);
    toInsert.push({
      outlet_id: ed.outlet_id,
      name,
      profile_id: ed.profile_id ?? null,
      editor_id: ed.id,
      created_by: profile.id,
    });
  }

  for (const candidate of candidateProfiles ?? []) {
    const name = candidate.full_name?.trim();
    if (!name || !candidate.outlet_id) continue;
    const nameKey = `${candidate.outlet_id}:${name.toLowerCase()}`;
    if (existingProfileIds.has(candidate.id) || existingNames.has(nameKey)) {
      continue;
    }
    existingProfileIds.add(candidate.id);
    existingNames.add(nameKey);
    toInsert.push({
      outlet_id: candidate.outlet_id,
      name,
      profile_id: candidate.id,
      editor_id: null,
      created_by: profile.id,
    });
  }

  if (toInsert.length > 0) {
    const { error: insertError } = await supabase
      .from("bundling_cashiers")
      .insert(toInsert);
    if (insertError) return { error: insertError.message };
  }

  revalidatePath("/bundling");
  revalidatePath("/statements");
  return { ok: true, importedCount: toInsert.length };
}

export async function createBundlingSale(formData: FormData) {
  const profile = await requireProfile();
  const outletRes = resolveOutletRaw(formData, profile);
  if ("error" in outletRes) return { error: outletRes.error };

  const parsed = SaleSchema.safeParse({
    outlet_id: outletRes.outletId,
    cashier_id: String(formData.get("cashier_id") ?? ""),
    package_id: String(formData.get("package_id") ?? ""),
    qty: formData.get("qty"),
    note: String(formData.get("note") ?? ""),
    sold_at: String(formData.get("sold_at") ?? ""),
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data penjualan bundling tidak valid",
    };
  }

  const soldAtRes = parseSoldAt(parsed.data.sold_at);
  if ("error" in soldAtRes) return { error: soldAtRes.error };

  const supabase = await createClient();
  const [
    { data: cashier, error: cashierError },
    { data: pkg, error: packageError },
  ] = await Promise.all([
    supabase
      .from("bundling_cashiers")
      .select("id, outlet_id, is_active")
      .eq("id", parsed.data.cashier_id)
      .maybeSingle(),
    supabase
      .from("bundling_packages")
      .select("id, discount_amount, is_active")
      .eq("id", parsed.data.package_id)
      .maybeSingle(),
  ]);

  if (cashierError) return { error: cashierError.message };
  if (packageError) return { error: packageError.message };
  if (!cashier || cashier.outlet_id !== parsed.data.outlet_id) {
    return { error: "Nama kasir tidak ditemukan pada outlet ini" };
  }
  if (!cashier.is_active) {
    return { error: "Kasir sedang berstatus nonaktif" };
  }
  if (!pkg) {
    return { error: "Paket bundling tidak ditemukan" };
  }
  if (!pkg.is_active) {
    return { error: "Paket bundling sedang nonaktif" };
  }

  const { error } = await supabase.from("bundling_sales").insert({
    outlet_id: parsed.data.outlet_id,
    cashier_id: parsed.data.cashier_id,
    package_id: parsed.data.package_id,
    qty: parsed.data.qty,
    discount_per_package: Number(pkg.discount_amount),
    note: parsed.data.note || null,
    sold_at: soldAtRes.iso,
    sale_date: soldAtRes.dateKey,
    created_by: profile.id,
  });

  if (error) return { error: error.message };

  revalidatePath("/bundling");
  return { ok: true };
}

export async function updateBundlingSale(id: string, formData: FormData) {
  const profile = await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID catatan bundling tidak valid" };
  }

  const outletRes = resolveOutletRaw(formData, profile);
  if ("error" in outletRes) return { error: outletRes.error };

  const parsed = SaleSchema.safeParse({
    outlet_id: outletRes.outletId,
    cashier_id: String(formData.get("cashier_id") ?? ""),
    package_id: String(formData.get("package_id") ?? ""),
    qty: formData.get("qty"),
    note: String(formData.get("note") ?? ""),
    sold_at: String(formData.get("sold_at") ?? ""),
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data penjualan bundling tidak valid",
    };
  }

  const soldAtRes = parseSoldAt(parsed.data.sold_at);
  if ("error" in soldAtRes) return { error: soldAtRes.error };

  const supabase = await createClient();
  const [
    { data: existing, error: existingError },
    { data: cashier, error: cashierError },
    { data: pkg, error: packageError },
  ] = await Promise.all([
    supabase
      .from("bundling_sales")
      .select("id, outlet_id, cashier_id, package_id, discount_per_package")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("bundling_cashiers")
      .select("id, outlet_id, is_active")
      .eq("id", parsed.data.cashier_id)
      .maybeSingle(),
    supabase
      .from("bundling_packages")
      .select("id, discount_amount, is_active")
      .eq("id", parsed.data.package_id)
      .maybeSingle(),
  ]);

  if (existingError) return { error: existingError.message };
  if (!existing) return { error: "Catatan penjualan bundling tidak ditemukan" };
  if (cashierError) return { error: cashierError.message };
  if (packageError) return { error: packageError.message };

  if (!cashier || cashier.outlet_id !== parsed.data.outlet_id) {
    return { error: "Nama kasir tidak ditemukan pada outlet ini" };
  }
  if (!cashier.is_active && cashier.id !== existing.cashier_id) {
    return { error: "Kasir sedang berstatus nonaktif" };
  }
  if (!pkg) {
    return { error: "Paket bundling tidak ditemukan" };
  }
  if (!pkg.is_active && pkg.id !== existing.package_id) {
    return { error: "Paket bundling sedang nonaktif" };
  }

  const discountPerPackage =
    pkg.id === existing.package_id
      ? Number(existing.discount_per_package)
      : Number(pkg.discount_amount);

  const { error } = await supabase
    .from("bundling_sales")
    .update({
      outlet_id: parsed.data.outlet_id,
      cashier_id: parsed.data.cashier_id,
      package_id: parsed.data.package_id,
      qty: parsed.data.qty,
      discount_per_package: discountPerPackage,
      note: parsed.data.note || null,
      sold_at: soldAtRes.iso,
      sale_date: soldAtRes.dateKey,
    })
    .eq("id", id);

  if (error) return { error: error.message };

  revalidatePath("/bundling");
  return { ok: true };
}

export async function deleteBundlingSale(id: string) {
  await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID catatan bundling tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("bundling_sales")
    .delete()
    .eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/bundling");
  return { ok: true };
}
