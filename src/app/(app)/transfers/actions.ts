"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile, type Profile } from "@/lib/auth";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { TransferReceiptItem } from "./transferData";

const BUCKET_NAME = "transfer-proof-files";
const UuidSchema = z.string().uuid();

const NullableUuidSchema = z
  .union([z.string().uuid(), z.literal(""), z.null(), z.undefined()])
  .transform((val) => (val ? val : null));

const NullableTimeSchema = z
  .union([
    z.string().trim().regex(/^\d{2}:\d{2}$/, "Format jam harus HH:MM"),
    z.literal(""),
    z.null(),
    z.undefined(),
  ])
  .transform((val) => (val ? val : null));

const ReceiptItemSchema = z.object({
  name: z.string().trim().min(1, "Nama item wajib diisi").max(160),
  qty: z.number().int().min(1).max(9999),
  unit_price: z.number().int().min(0).max(999_999_999),
  subtotal: z.number().int().min(0).max(999_999_999),
});

const TransferProofSchema = z.object({
  outlet_id: z.string().uuid("Outlet wajib dipilih"),
  bank_account_id: NullableUuidSchema,
  order_source: z.enum(["pos", "whatsapp"]),
  transfer_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal tidak valid"),
  transfer_time: NullableTimeSchema,
  transfer_amount: z
    .number()
    .int()
    .min(1, "Nominal transfer wajib lebih dari 0")
    .max(999_999_999),
  order_amount: z.number().int().min(0).max(999_999_999).default(0),
  shipping_fee: z.number().int().min(0).max(999_999_999).default(0),
  actual_shipping_fee: z
    .union([
      z.number().int().min(0).max(999_999_999),
      z.null(),
      z.undefined(),
    ])
    .transform((val) => (val === undefined ? null : val)),
  courier_name: z.string().trim().max(80).optional().nullable(),
  tracking_number: z.string().trim().max(100).optional().nullable(),
  sender_name: z.string().trim().max(120).optional().nullable(),
  sender_bank: z.string().trim().max(80).optional().nullable(),
  reference_number: z.string().trim().max(100).optional().nullable(),
  receipt_number: z.string().trim().max(100).optional().nullable(),
  receipt_items: z.array(ReceiptItemSchema).max(50).default([]),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const VerifySchema = z.object({
  status: z.enum(["pending", "verified", "issue"]),
  verification_note: z.string().trim().max(500).optional().nullable(),
});

const BankAccountSchema = z.object({
  label: z.string().trim().min(2, "Label minimal 2 karakter").max(100),
  bank_name: z.string().trim().min(2, "Nama bank minimal 2 karakter").max(60),
  account_number: z
    .string()
    .trim()
    .min(3, "Nomor rekening minimal 3 karakter")
    .max(60),
  account_holder: z
    .string()
    .trim()
    .min(2, "Atas nama minimal 2 karakter")
    .max(120),
  outlet_id: NullableUuidSchema,
  is_active: z.boolean().default(true),
});

export type TransferProofInput = {
  outlet_id: string;
  bank_account_id?: string | null;
  order_source: "pos" | "whatsapp";
  transfer_date: string;
  transfer_time?: string | null;
  transfer_amount: number;
  order_amount?: number;
  shipping_fee?: number;
  actual_shipping_fee?: number | null;
  courier_name?: string | null;
  tracking_number?: string | null;
  sender_name?: string | null;
  sender_bank?: string | null;
  reference_number?: string | null;
  receipt_number?: string | null;
  receipt_items?: TransferReceiptItem[];
  notes?: string | null;
};

export type BankAccountInput = {
  label: string;
  bank_name: string;
  account_number: string;
  account_holder: string;
  outlet_id?: string | null;
  is_active?: boolean;
};

function sanitizeTransferInput(input: TransferProofInput, profile: Profile) {
  const outletId =
    profile.role === "kasir" ? (profile.outlet_id ?? "") : input.outlet_id;
  if (profile.role === "kasir" && !outletId) {
    return { error: "Profil kasir belum diassign ke outlet" } as const;
  }

  const parsed = TransferProofSchema.safeParse({
    ...input,
    outlet_id: outletId,
  });
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data bukti transfer tidak valid",
    } as const;
  }

  const d = parsed.data;
  return {
    data: {
      outlet_id: d.outlet_id,
      bank_account_id: d.bank_account_id,
      order_source: d.order_source,
      transfer_date: d.transfer_date,
      transfer_time: d.transfer_time,
      transfer_amount: d.transfer_amount,
      order_amount: d.order_amount,
      shipping_fee: d.shipping_fee,
      actual_shipping_fee: d.actual_shipping_fee,
      courier_name: d.courier_name?.trim() || null,
      tracking_number: d.tracking_number?.trim() || null,
      sender_name: d.sender_name?.trim() || null,
      sender_bank: d.sender_bank?.trim() || null,
      reference_number: d.reference_number?.trim() || null,
      receipt_number: d.receipt_number?.trim() || null,
      receipt_items: d.receipt_items,
      notes: d.notes?.trim() || null,
    },
  } as const;
}

async function checkDuplicateReference(
  referenceNumber: string | null,
  excludeId?: string,
): Promise<boolean> {
  if (!referenceNumber) return false;
  try {
    const admin = createAdminClient();
    let query = admin
      .from("transfer_proofs")
      .select("id")
      .ilike("reference_number", referenceNumber)
      .limit(1);
    if (excludeId) {
      query = query.neq("id", excludeId);
    }
    const { data } = await query;
    return Boolean(data && data.length > 0);
  } catch {
    return false;
  }
}

function revalidateTransferPages() {
  revalidatePath("/transfers");
  revalidatePath("/dashboard");
}

export async function createTransferProof(input: TransferProofInput) {
  const profile = await requireProfile();
  const payload = sanitizeTransferInput(input, profile);
  if ("error" in payload) return { error: payload.error };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transfer_proofs")
    .insert({
      ...payload.data,
      status: "pending",
      created_by: profile.id,
      updated_by: profile.id,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };

  const duplicateRef = await checkDuplicateReference(
    payload.data.reference_number,
    String(data.id),
  );
  revalidateTransferPages();
  return { ok: true, id: String(data.id), duplicateRef };
}

export async function updateTransferProof(
  id: string,
  input: TransferProofInput,
) {
  const profile = await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID bukti transfer tidak valid" };
  }
  const payload = sanitizeTransferInput(input, profile);
  if ("error" in payload) return { error: payload.error };

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("transfer_proofs")
    .select("id, outlet_id, status")
    .eq("id", id)
    .maybeSingle();

  if (readError) return { error: readError.message };
  if (!existing) return { error: "Data bukti transfer tidak ditemukan" };

  if (profile.role !== "super_admin" && existing.status === "verified") {
    return { error: "Data sudah diverifikasi admin dan terkunci" };
  }

  const nextStatus =
    profile.role !== "super_admin" && existing.status === "issue"
      ? "pending"
      : existing.status;

  const { data: updated, error } = await supabase
    .from("transfer_proofs")
    .update({
      ...payload.data,
      status: nextStatus,
      updated_by: profile.id,
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!updated) {
    return { error: "Data bukti transfer tidak ditemukan atau terkunci" };
  }

  if (
    profile.role === "super_admin" &&
    existing.outlet_id !== payload.data.outlet_id
  ) {
    const admin = createAdminClient();
    const { error: syncError } = await admin
      .from("transfer_proof_files")
      .update({ outlet_id: payload.data.outlet_id })
      .eq("transfer_proof_id", id);
    if (syncError) {
      return {
        error: `Data diperbarui, namun sinkronisasi outlet file gagal: ${syncError.message}`,
      };
    }
  }

  const duplicateRef = await checkDuplicateReference(
    payload.data.reference_number,
    id,
  );
  revalidateTransferPages();
  return { ok: true, duplicateRef };
}

export async function verifyTransferProof(
  id: string,
  input: { status: "pending" | "verified" | "issue"; verification_note?: string | null },
) {
  const profile = await requireProfile();
  if (profile.role !== "super_admin") {
    return { error: "Hanya Super Admin yang dapat memverifikasi bukti transfer" };
  }
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID bukti transfer tidak valid" };
  }
  const parsed = VerifySchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Status tidak valid" };
  }

  const { status, verification_note } = parsed.data;
  if (status === "issue" && !verification_note?.trim()) {
    return { error: "Catatan wajib diisi saat menandai Bermasalah" };
  }

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("transfer_proofs")
    .update({
      status,
      verification_note:
        status === "pending" ? null : verification_note?.trim() || null,
      verified_by: status === "pending" ? null : profile.id,
      verified_at: status === "pending" ? null : new Date().toISOString(),
      updated_by: profile.id,
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!updated) return { error: "Data bukti transfer tidak ditemukan" };

  revalidateTransferPages();
  return { ok: true };
}

export async function deleteTransferProof(id: string) {
  const profile = await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID bukti transfer tidak valid" };
  }

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("transfer_proofs")
    .select("id, status")
    .eq("id", id)
    .maybeSingle();

  if (readError) return { error: readError.message };
  if (!existing) return { error: "Data bukti transfer tidak ditemukan" };

  if (profile.role !== "super_admin" && existing.status !== "pending") {
    return { error: "Hanya data berstatus Menunggu Cek yang dapat dihapus kasir" };
  }

  const { data: files, error: filesError } = await supabase
    .from("transfer_proof_files")
    .select("storage_path")
    .eq("transfer_proof_id", id);

  if (filesError) return { error: filesError.message };

  const paths = (files ?? [])
    .map((f) => String(f.storage_path ?? ""))
    .filter(Boolean);

  const { data: deleted, error: delError } = await supabase
    .from("transfer_proofs")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (delError) return { error: delError.message };
  if (!deleted) return { error: "Data bukti transfer tidak ditemukan" };

  if (paths.length > 0) {
    const admin = createAdminClient();
    await admin.storage.from(BUCKET_NAME).remove(paths).catch(() => {});
  }

  revalidateTransferPages();
  return { ok: true };
}

/* =====================================================================
 * Master Rekening Penerimaan (khusus Super Admin)
 * ===================================================================== */

export async function createBankAccount(input: BankAccountInput) {
  const profile = await requireProfile();
  if (profile.role !== "super_admin") {
    return { error: "Hanya Super Admin yang dapat mengelola rekening" };
  }
  const parsed = BankAccountSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data rekening tidak valid" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("transfer_bank_accounts")
    .insert(parsed.data)
    .select("id")
    .single();

  if (error) return { error: error.message };
  revalidatePath("/transfers");
  return { ok: true, id: String(data.id) };
}

export async function updateBankAccount(id: string, input: BankAccountInput) {
  const profile = await requireProfile();
  if (profile.role !== "super_admin") {
    return { error: "Hanya Super Admin yang dapat mengelola rekening" };
  }
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID rekening tidak valid" };
  }
  const parsed = BankAccountSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data rekening tidak valid" };
  }

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("transfer_bank_accounts")
    .update(parsed.data)
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!updated) return { error: "Rekening tidak ditemukan" };
  revalidatePath("/transfers");
  return { ok: true };
}

export async function toggleBankAccountActive(id: string, isActive: boolean) {
  const profile = await requireProfile();
  if (profile.role !== "super_admin") {
    return { error: "Hanya Super Admin yang dapat mengelola rekening" };
  }
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID rekening tidak valid" };
  }

  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("transfer_bank_accounts")
    .update({ is_active: isActive })
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!updated) return { error: "Rekening tidak ditemukan" };
  revalidatePath("/transfers");
  return { ok: true };
}

export async function deleteBankAccount(id: string) {
  const profile = await requireProfile();
  if (profile.role !== "super_admin") {
    return { error: "Hanya Super Admin yang dapat mengelola rekening" };
  }
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID rekening tidak valid" };
  }

  const supabase = await createClient();
  const { data: deleted, error } = await supabase
    .from("transfer_bank_accounts")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!deleted) return { error: "Rekening tidak ditemukan" };
  revalidatePath("/transfers");
  return { ok: true };
}
