import { requireProfile } from "@/lib/auth";
import {
  daysAgoWIBKey,
  firstParam,
  isValidDateKey,
  todayWIBKey,
} from "@/lib/date";
import { getCachedOutletsForProfile } from "@/lib/mastersCache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { uuidParam } from "@/lib/utils";
import { TransfersClient } from "./TransfersClient";
import {
  normalizeTransfersTab,
  type TransferBankAccount,
  type TransferProofRecord,
} from "./transferData";

export const dynamic = "force-dynamic";

const MAX_ROWS = 500;

type SP = {
  tab?: string | string[];
  from?: string | string[];
  to?: string | string[];
  outlet?: string | string[];
  bank?: string | string[];
  source?: string | string[];
  status?: string | string[];
  q?: string | string[];
};

export default async function TransfersPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const [profile, params] = await Promise.all([requireProfile(), searchParams]);
  const supabase = await createClient();
  const isAdmin = profile.role === "super_admin";

  const activeTab = normalizeTransfersTab(firstParam(params.tab), isAdmin);
  const todayWib = todayWIBKey();

  const rawFrom = firstParam(params.from);
  const rawTo = firstParam(params.to);
  let from = isValidDateKey(rawFrom) ? rawFrom : daysAgoWIBKey(6);
  let to = isValidDateKey(rawTo) ? rawTo : todayWib;
  let rangeWasReversed = false;
  if (from > to) {
    [from, to] = [to, from];
    rangeWasReversed = true;
  }

  const outlet = isAdmin ? uuidParam(firstParam(params.outlet)) : "";
  const bank = uuidParam(firstParam(params.bank));
  const rawSource = firstParam(params.source);
  const source: "all" | "pos" | "whatsapp" =
    rawSource === "pos" || rawSource === "whatsapp" ? rawSource : "all";
  const rawStatus = firstParam(params.status);
  const status: "all" | "pending" | "verified" | "issue" =
    rawStatus === "pending" ||
    rawStatus === "verified" ||
    rawStatus === "issue"
      ? rawStatus
      : "all";
  const q = firstParam(params.q).trim();

  async function fetchBankAccounts(): Promise<{
    rows: TransferBankAccount[];
    error: string | null;
  }> {
    const { data, error } = await supabase
      .from("transfer_bank_accounts")
      .select(
        "id,label,bank_name,account_number,account_holder,outlet_id,is_active,created_at,updated_at,outlets(name)",
      )
      .order("is_active", { ascending: false })
      .order("label");
    if (error) return { rows: [], error: error.message };
    return { rows: (data ?? []) as unknown as TransferBankAccount[], error: null };
  }

  async function fetchTransferProofs(): Promise<{
    rows: TransferProofRecord[];
    error: string | null;
  }> {
    let query = supabase
      .from("transfer_proofs")
      .select(
        "id,outlet_id,bank_account_id,order_source,transfer_date,transfer_time,transfer_amount,order_amount,shipping_fee,actual_shipping_fee,courier_name,tracking_number,sender_name,sender_bank,reference_number,receipt_number,receipt_items,notes,status,verification_note,verified_by,verified_at,created_by,updated_by,created_at,updated_at,outlets(name),transfer_bank_accounts(id,label,bank_name,account_number,account_holder),transfer_proof_files(id,transfer_proof_id,file_kind,file_name,mime_type,file_size,file_sha256,created_at)",
      )
      .gte("transfer_date", from)
      .lte("transfer_date", to)
      .order("transfer_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(MAX_ROWS);

    if (profile.role === "kasir") {
      query = profile.outlet_id
        ? query.eq("outlet_id", profile.outlet_id)
        : query.is("outlet_id", null);
    }
    if (outlet) query = query.eq("outlet_id", outlet);

    const { data, error } = await query;
    if (error) return { rows: [], error: error.message };
    return {
      rows: (data ?? []) as unknown as TransferProofRecord[],
      error: null,
    };
  }

  const [{ data: outlets }, bankResult, proofsResult] = await Promise.all([
    getCachedOutletsForProfile(profile),
    fetchBankAccounts(),
    fetchTransferProofs(),
  ]);

  // Tandai duplikat lintas outlet secara aman (hanya ID boolean flag untuk baris yang sudah lolos RLS)
  const duplicateRefIds: string[] = [];
  const duplicatePhotoIds: string[] = [];
  if (proofsResult.rows.length > 0) {
    try {
      const admin = createAdminClient();
      const refs = Array.from(
        new Set(
          proofsResult.rows
            .map((r) => (r.reference_number ?? "").trim().toLowerCase())
            .filter(Boolean),
        ),
      );
      const hashes = Array.from(
        new Set(
          proofsResult.rows.flatMap((r) =>
            (r.transfer_proof_files ?? [])
              .filter((f) => f.file_kind === "transfer_proof" && f.file_sha256)
              .map((f) => f.file_sha256),
          ),
        ),
      );

      if (refs.length > 0) {
        const refCounts = new Map<string, Set<string>>();
        const { data: allRefRows } = await admin
          .from("transfer_proofs")
          .select("id, reference_number")
          .not("reference_number", "is", null)
          .limit(5000);
        for (const row of allRefRows ?? []) {
          const norm = String(row.reference_number ?? "").trim().toLowerCase();
          if (!norm || !refs.includes(norm)) continue;
          const set = refCounts.get(norm) ?? new Set<string>();
          set.add(String(row.id));
          refCounts.set(norm, set);
        }
        for (const row of proofsResult.rows) {
          const norm = (row.reference_number ?? "").trim().toLowerCase();
          if (norm && (refCounts.get(norm)?.size ?? 0) > 1) {
            duplicateRefIds.push(row.id);
          }
        }
      }

      if (hashes.length > 0) {
        const hashCounts = new Map<string, Set<string>>();
        const { data: allHashRows } = await admin
          .from("transfer_proof_files")
          .select("transfer_proof_id, file_sha256")
          .eq("file_kind", "transfer_proof")
          .in("file_sha256", hashes)
          .limit(5000);
        for (const row of allHashRows ?? []) {
          const h = String(row.file_sha256 ?? "");
          if (!h) continue;
          const set = hashCounts.get(h) ?? new Set<string>();
          set.add(String(row.transfer_proof_id));
          hashCounts.set(h, set);
        }
        for (const row of proofsResult.rows) {
          const hasDup = (row.transfer_proof_files ?? []).some(
            (f) =>
              f.file_kind === "transfer_proof" &&
              (hashCounts.get(f.file_sha256)?.size ?? 0) > 1,
          );
          if (hasDup) duplicatePhotoIds.push(row.id);
        }
      }
    } catch {
      // Non-fatal: jangan gagalkan halaman bila cek duplikat sementara terkendala
    }
  }

  return (
    <TransfersClient
      activeTab={activeTab}
      todayWib={todayWib}
      role={profile.role}
      myOutletId={profile.outlet_id}
      outlets={outlets ?? []}
      bankAccounts={bankResult.rows}
      bankAccountsError={bankResult.error}
      proofs={proofsResult.rows}
      proofsError={proofsResult.error}
      duplicateRefIds={duplicateRefIds}
      duplicatePhotoIds={duplicatePhotoIds}
      filter={{ from, to, outlet, bank, source, status, q, rangeWasReversed }}
    />
  );
}
