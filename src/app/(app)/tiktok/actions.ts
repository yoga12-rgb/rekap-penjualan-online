"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireProfile, type Profile } from "@/lib/auth";
import { isoToWIBDateKey, wibLocalToIso } from "@/lib/date";
import { normalizeNameKey } from "@/app/(app)/statements/statementData";
import { resolveTikTokMediaServer } from "@/lib/tiktokEmbed";
import { createClient } from "@/lib/supabase/server";
import {
  normalizeTikTokUsername,
  validateAndNormalizeTikTokAccountUrl,
  validateAndNormalizeTikTokUrl,
} from "./tiktokData";

const UuidSchema = z.string().uuid("ID tidak valid");

const AccountSchema = z.object({
  outlet_id: z.string().uuid("Outlet tidak valid"),
  username: z.string().trim().min(1, "Username TikTok wajib diisi"),
  display_name: z
    .string()
    .trim()
    .max(80, "Nama tampilan maksimal 80 karakter")
    .optional(),
});

const EditorSchema = z.object({
  outlet_id: z.string().uuid("Outlet tidak valid"),
  name: z
    .string()
    .trim()
    .min(2, "Nama anggota tim minimal 2 karakter")
    .max(80, "Nama anggota tim maksimal 80 karakter"),
  profile_id: z.string().uuid("Akun login tidak valid").optional().or(z.literal("")),
});

const ContentLogSchema = z.object({
  outlet_id: z.string().uuid("Outlet tidak valid"),
  tiktok_account_id: z.string().uuid("Akun TikTok wajib dipilih"),
  editor_id: z.string().uuid("Nama editor wajib dipilih"),
  video_url: z.string().trim().min(1, "Link video TikTok wajib diisi"),
  uploaded_at: z.string().trim().optional(),
  title: z.string().trim().max(150, "Judul maksimal 150 karakter").optional(),
  note: z.string().trim().max(300, "Catatan maksimal 300 karakter").optional(),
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
    return { error: parsed.error.issues[0]?.message ?? "Outlet wajib dipilih" } as const;
  }
  return { outletId: parsed.data } as const;
}

function parseUploadedAt(raw?: string) {
  const value = raw?.trim();
  if (!value) {
    const iso = new Date().toISOString();
    return { iso, dateKey: isoToWIBDateKey(iso) } as const;
  }
  const iso = wibLocalToIso(value);
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return { error: "Format tanggal & jam upload tidak valid" } as const;
  }
  const normalizedIso = parsed.toISOString();
  return {
    iso: normalizedIso,
    dateKey: isoToWIBDateKey(normalizedIso),
  } as const;
}

export async function createTikTokAccount(formData: FormData) {
  const profile = await requireProfile();
  const outletRes = resolveOutletRaw(formData, profile);
  if ("error" in outletRes) return { error: outletRes.error };

  const parsed = AccountSchema.safeParse({
    outlet_id: outletRes.outletId,
    username: String(formData.get("username") ?? ""),
    display_name: String(formData.get("display_name") ?? ""),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data akun tidak valid" };
  }

  const username = normalizeTikTokUsername(parsed.data.username);
  if (!username) {
    return {
      error:
        "Username TikTok tidak valid (2-24 karakter: huruf kecil, angka, titik, atau underscore)",
    };
  }

  const accountUrlRes = validateAndNormalizeTikTokAccountUrl(
    String(formData.get("account_url") ?? ""),
    username,
  );
  if ("error" in accountUrlRes) return { error: accountUrlRes.error };

  const supabase = await createClient();
  const { error } = await supabase.from("tiktok_accounts").insert({
    outlet_id: parsed.data.outlet_id,
    username,
    display_name: parsed.data.display_name || null,
    account_url: accountUrlRes.url,
    created_by: profile.id,
  });

  if (error) {
    if (error.code === "23505") {
      return { error: `Akun @${username} sudah terdaftar di outlet ini` };
    }
    return { error: error.message };
  }

  revalidatePath("/tiktok");
  return { ok: true };
}

export async function updateTikTokAccount(id: string, formData: FormData) {
  const profile = await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID akun TikTok tidak valid" };
  }

  const outletRes = resolveOutletRaw(formData, profile);
  if ("error" in outletRes) return { error: outletRes.error };

  const parsed = AccountSchema.safeParse({
    outlet_id: outletRes.outletId,
    username: String(formData.get("username") ?? ""),
    display_name: String(formData.get("display_name") ?? ""),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data akun tidak valid" };
  }

  const username = normalizeTikTokUsername(parsed.data.username);
  if (!username) {
    return {
      error:
        "Username TikTok tidak valid (2-24 karakter: huruf kecil, angka, titik, atau underscore)",
    };
  }

  const accountUrlRes = validateAndNormalizeTikTokAccountUrl(
    String(formData.get("account_url") ?? ""),
    username,
  );
  if ("error" in accountUrlRes) return { error: accountUrlRes.error };

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("tiktok_accounts")
    .select("id, outlet_id, is_active")
    .eq("id", id)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!existing) return { error: "Akun TikTok tidak ditemukan" };

  if (existing.outlet_id !== parsed.data.outlet_id) {
    const { count, error: countError } = await supabase
      .from("tiktok_content_logs")
      .select("id", { count: "exact", head: true })
      .eq("tiktok_account_id", id);
    if (countError) return { error: countError.message };
    if ((count ?? 0) > 0) {
      return {
        error:
          "Outlet akun tidak dapat diubah karena akun ini sudah memiliki riwayat konten",
      };
    }
  }

  const rawActive = formData.get("is_active");
  const isActive =
    rawActive === null ? existing.is_active : String(rawActive) === "true";

  const { error } = await supabase
    .from("tiktok_accounts")
    .update({
      outlet_id: parsed.data.outlet_id,
      username,
      display_name: parsed.data.display_name || null,
      account_url: accountUrlRes.url,
      is_active: isActive,
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return { error: `Akun @${username} sudah terdaftar di outlet ini` };
    }
    return { error: error.message };
  }

  revalidatePath("/tiktok");
  return { ok: true };
}

export async function toggleTikTokAccountActive(id: string, isActive: boolean) {
  await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID akun TikTok tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("tiktok_accounts")
    .update({ is_active: isActive })
    .eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/tiktok");
  return { ok: true };
}

export async function deleteTikTokAccount(id: string) {
  await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID akun TikTok tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("tiktok_accounts")
    .delete()
    .eq("id", id);
  if (error) {
    if (error.code === "23503") {
      return {
        error:
          "Akun sudah memiliki riwayat konten. Nonaktifkan saja akun ini agar data riwayat tetap aman.",
      };
    }
    return { error: error.message };
  }

  revalidatePath("/tiktok");
  return { ok: true };
}

export async function createTikTokEditor(formData: FormData) {
  const profile = await requireProfile();
  const outletRes = resolveOutletRaw(formData, profile);
  if ("error" in outletRes) return { error: outletRes.error };

  const parsed = EditorSchema.safeParse({
    outlet_id: outletRes.outletId,
    name: String(formData.get("name") ?? ""),
    profile_id: String(formData.get("profile_id") ?? ""),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data anggota tim tidak valid" };
  }

  const supabase = await createClient();
  const { data: created, error } = await supabase
    .from("tiktok_editors")
    .insert({
      outlet_id: parsed.data.outlet_id,
      name: parsed.data.name,
      profile_id: parsed.data.profile_id || null,
      created_by: profile.id,
    })
    .select("id, outlet_id, name, profile_id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { error: "Nama anggota tim sudah ada di outlet ini" };
    }
    return { error: error.message };
  }

  // Best-effort auto-link/create ke bundling_cashiers agar daftar kasir tetap sinkron.
  if (created) {
    try {
      const { data: outletCashiers } = await supabase
        .from("bundling_cashiers")
        .select("id, name, editor_id")
        .eq("outlet_id", created.outlet_id);
      const targetKey = normalizeNameKey(created.name);
      const matched = (
        (outletCashiers ?? []) as Array<{
          id: string;
          name: string;
          editor_id: string | null;
        }>
      ).find((row) => normalizeNameKey(row.name ?? "") === targetKey);
      if (matched) {
        if (!matched.editor_id) {
          await supabase
            .from("bundling_cashiers")
            .update({ editor_id: created.id, name: created.name })
            .eq("id", matched.id);
        }
      } else {
        await supabase.from("bundling_cashiers").insert({
          outlet_id: created.outlet_id,
          name: created.name,
          profile_id: created.profile_id,
          editor_id: created.id,
          created_by: profile.id,
        });
      }
    } catch {
      // Non-fatal: editor TikTok tetap berhasil dibuat meski sinkronisasi kasir bentrok.
    }
  }

  revalidatePath("/tiktok");
  revalidatePath("/bundling");
  revalidatePath("/statements");
  return { ok: true };
}

export async function updateTikTokEditor(id: string, formData: FormData) {
  const profile = await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID anggota tim tidak valid" };
  }

  const outletRes = resolveOutletRaw(formData, profile);
  if ("error" in outletRes) return { error: outletRes.error };

  const parsed = EditorSchema.safeParse({
    outlet_id: outletRes.outletId,
    name: String(formData.get("name") ?? ""),
    profile_id: String(formData.get("profile_id") ?? ""),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data anggota tim tidak valid" };
  }

  const supabase = await createClient();
  const { data: existing, error: readError } = await supabase
    .from("tiktok_editors")
    .select("id, outlet_id, is_active, profile_id")
    .eq("id", id)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!existing) return { error: "Anggota tim tidak ditemukan" };

  if (existing.outlet_id !== parsed.data.outlet_id) {
    const { count, error: countError } = await supabase
      .from("tiktok_content_logs")
      .select("id", { count: "exact", head: true })
      .eq("editor_id", id);
    if (countError) return { error: countError.message };
    if ((count ?? 0) > 0) {
      return {
        error:
          "Outlet anggota tim tidak dapat diubah karena sudah memiliki riwayat konten",
      };
    }
  }

  const rawActive = formData.get("is_active");
  const isActive =
    rawActive === null ? existing.is_active : String(rawActive) === "true";

  const { error } = await supabase
    .from("tiktok_editors")
    .update({
      outlet_id: parsed.data.outlet_id,
      name: parsed.data.name,
      profile_id:
        formData.has("profile_id")
          ? parsed.data.profile_id || null
          : existing.profile_id,
      is_active: isActive,
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return { error: "Nama anggota tim sudah ada di outlet ini" };
    }
    return { error: error.message };
  }

  revalidatePath("/tiktok");
  revalidatePath("/bundling");
  revalidatePath("/statements");
  return { ok: true };
}

export async function toggleTikTokEditorActive(id: string, isActive: boolean) {
  await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID anggota tim tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("tiktok_editors")
    .update({ is_active: isActive })
    .eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/tiktok");
  return { ok: true };
}

export async function deleteTikTokEditor(id: string) {
  await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID anggota tim tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("tiktok_editors")
    .delete()
    .eq("id", id);
  if (error) {
    if (error.code === "23503") {
      return {
        error:
          "Anggota tim sudah memiliki riwayat konten. Nonaktifkan saja agar data riwayat tetap aman.",
      };
    }
    return { error: error.message };
  }

  revalidatePath("/tiktok");
  return { ok: true };
}

export async function importEditorsFromProfiles(outletId?: string) {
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

  let profilesQuery = supabase
    .from("profiles")
    .select("id, full_name, outlet_id, role")
    .eq("role", "kasir")
    .not("outlet_id", "is", null);

  let existingQuery = supabase
    .from("tiktok_editors")
    .select("outlet_id, name, profile_id");

  if (targetOutletId) {
    profilesQuery = profilesQuery.eq("outlet_id", targetOutletId);
    existingQuery = existingQuery.eq("outlet_id", targetOutletId);
  }

  const [
    { data: candidateProfiles, error: profilesError },
    { data: existingEditors, error: existingError },
  ] = await Promise.all([profilesQuery, existingQuery]);

  if (profilesError) return { error: profilesError.message };
  if (existingError) return { error: existingError.message };

  const existingProfileIds = new Set(
    (existingEditors ?? [])
      .map((editor) => editor.profile_id)
      .filter((value): value is string => Boolean(value)),
  );
  const existingNames = new Set(
    (existingEditors ?? []).map(
      (editor) => `${editor.outlet_id}:${editor.name.trim().toLowerCase()}`,
    ),
  );

  const toInsert: Array<{
    outlet_id: string;
    name: string;
    profile_id: string;
    created_by: string;
  }> = [];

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
      created_by: profile.id,
    });
  }

  if (toInsert.length > 0) {
    const { error: insertError } = await supabase
      .from("tiktok_editors")
      .insert(toInsert);
    if (insertError) return { error: insertError.message };
  }

  revalidatePath("/tiktok");
  return { ok: true, importedCount: toInsert.length };
}

export async function createTikTokContentLog(formData: FormData) {
  const profile = await requireProfile();
  const outletRes = resolveOutletRaw(formData, profile);
  if ("error" in outletRes) return { error: outletRes.error };

  const parsed = ContentLogSchema.safeParse({
    outlet_id: outletRes.outletId,
    tiktok_account_id: String(formData.get("tiktok_account_id") ?? ""),
    editor_id: String(formData.get("editor_id") ?? ""),
    video_url: String(formData.get("video_url") ?? ""),
    uploaded_at: String(formData.get("uploaded_at") ?? ""),
    title: String(formData.get("title") ?? ""),
    note: String(formData.get("note") ?? ""),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data upload tidak valid" };
  }

  const urlRes = validateAndNormalizeTikTokUrl(parsed.data.video_url);
  if ("error" in urlRes) return { error: urlRes.error };

  const uploadedRes = parseUploadedAt(parsed.data.uploaded_at);
  if ("error" in uploadedRes) return { error: uploadedRes.error };

  const supabase = await createClient();
  const [
    { data: account, error: accountError },
    { data: editor, error: editorError },
  ] = await Promise.all([
    supabase
      .from("tiktok_accounts")
      .select("id, outlet_id, is_active")
      .eq("id", parsed.data.tiktok_account_id)
      .maybeSingle(),
    supabase
      .from("tiktok_editors")
      .select("id, outlet_id, is_active")
      .eq("id", parsed.data.editor_id)
      .maybeSingle(),
  ]);

  if (accountError) return { error: accountError.message };
  if (editorError) return { error: editorError.message };
  if (!account || account.outlet_id !== parsed.data.outlet_id) {
    return { error: "Akun TikTok tidak ditemukan pada outlet ini" };
  }
  if (!account.is_active) {
    return { error: "Akun TikTok sedang nonaktif" };
  }
  if (!editor || editor.outlet_id !== parsed.data.outlet_id) {
    return { error: "Anggota tim/editor tidak ditemukan pada outlet ini" };
  }
  if (!editor.is_active) {
    return { error: "Anggota tim/editor sedang nonaktif" };
  }

  // Best-effort resolve agar video langsung siap diputar di Recent Update.
  const media = await resolveTikTokMediaServer(urlRes.url);

  const { error } = await supabase.from("tiktok_content_logs").insert({
    outlet_id: parsed.data.outlet_id,
    tiktok_account_id: parsed.data.tiktok_account_id,
    editor_id: parsed.data.editor_id,
    video_url: urlRes.url,
    normalized_video_url: urlRes.normalized,
    tiktok_video_id: media?.videoId ?? null,
    tiktok_media_type: media?.mediaType ?? null,
    title: parsed.data.title || null,
    note: parsed.data.note || null,
    uploaded_at: uploadedRes.iso,
    upload_date: uploadedRes.dateKey,
    created_by: profile.id,
  });

  if (error) {
    if (error.code === "23505") {
      return { error: "Link video TikTok ini sudah pernah dicatat sebelumnya" };
    }
    return { error: error.message };
  }

  revalidatePath("/tiktok");
  return { ok: true };
}

export async function updateTikTokContentLog(id: string, formData: FormData) {
  const profile = await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID catatan upload tidak valid" };
  }

  const outletRes = resolveOutletRaw(formData, profile);
  if ("error" in outletRes) return { error: outletRes.error };

  const parsed = ContentLogSchema.safeParse({
    outlet_id: outletRes.outletId,
    tiktok_account_id: String(formData.get("tiktok_account_id") ?? ""),
    editor_id: String(formData.get("editor_id") ?? ""),
    video_url: String(formData.get("video_url") ?? ""),
    uploaded_at: String(formData.get("uploaded_at") ?? ""),
    title: String(formData.get("title") ?? ""),
    note: String(formData.get("note") ?? ""),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data upload tidak valid" };
  }

  const urlRes = validateAndNormalizeTikTokUrl(parsed.data.video_url);
  if ("error" in urlRes) return { error: urlRes.error };

  const uploadedRes = parseUploadedAt(parsed.data.uploaded_at);
  if ("error" in uploadedRes) return { error: uploadedRes.error };

  const supabase = await createClient();
  const [
    { data: existing, error: existingError },
    { data: account, error: accountError },
    { data: editor, error: editorError },
  ] = await Promise.all([
    supabase
      .from("tiktok_content_logs")
      .select(
        "id, outlet_id, tiktok_account_id, editor_id, normalized_video_url, tiktok_video_id, tiktok_media_type",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("tiktok_accounts")
      .select("id, outlet_id, is_active")
      .eq("id", parsed.data.tiktok_account_id)
      .maybeSingle(),
    supabase
      .from("tiktok_editors")
      .select("id, outlet_id, is_active")
      .eq("id", parsed.data.editor_id)
      .maybeSingle(),
  ]);

  if (existingError) return { error: existingError.message };
  if (!existing) return { error: "Catatan upload tidak ditemukan" };
  if (accountError) return { error: accountError.message };
  if (editorError) return { error: editorError.message };

  if (!account || account.outlet_id !== parsed.data.outlet_id) {
    return { error: "Akun TikTok tidak ditemukan pada outlet ini" };
  }
  if (!account.is_active && account.id !== existing.tiktok_account_id) {
    return { error: "Akun TikTok sedang nonaktif" };
  }
  if (!editor || editor.outlet_id !== parsed.data.outlet_id) {
    return { error: "Anggota tim/editor tidak ditemukan pada outlet ini" };
  }
  if (!editor.is_active && editor.id !== existing.editor_id) {
    return { error: "Anggota tim/editor sedang nonaktif" };
  }

  const shouldResolveEmbed =
    urlRes.normalized !== existing.normalized_video_url ||
    !existing.tiktok_video_id;
  const media = shouldResolveEmbed
    ? await resolveTikTokMediaServer(urlRes.url)
    : null;

  const { error } = await supabase
    .from("tiktok_content_logs")
    .update({
      outlet_id: parsed.data.outlet_id,
      tiktok_account_id: parsed.data.tiktok_account_id,
      editor_id: parsed.data.editor_id,
      video_url: urlRes.url,
      normalized_video_url: urlRes.normalized,
      tiktok_video_id: shouldResolveEmbed
        ? (media?.videoId ?? null)
        : existing.tiktok_video_id,
      tiktok_media_type: shouldResolveEmbed
        ? (media?.mediaType ?? null)
        : existing.tiktok_media_type,
      title: parsed.data.title || null,
      note: parsed.data.note || null,
      uploaded_at: uploadedRes.iso,
      upload_date: uploadedRes.dateKey,
    })
    .eq("id", id);

  if (error) {
    if (error.code === "23505") {
      return { error: "Link video TikTok ini sudah pernah dicatat sebelumnya" };
    }
    return { error: error.message };
  }

  revalidatePath("/tiktok");
  return { ok: true };
}

export async function deleteTikTokContentLog(id: string) {
  await requireProfile();
  if (!UuidSchema.safeParse(id).success) {
    return { error: "ID catatan upload tidak valid" };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("tiktok_content_logs")
    .delete()
    .eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/tiktok");
  return { ok: true };
}
