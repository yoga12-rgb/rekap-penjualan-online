"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  Landmark,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  Store,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { MerchantBadge } from "@/components/MerchantBadge";
import { toast } from "@/components/Toast";
import { ColorPicker } from "@/components/ui/ColorPicker";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { BackToTop } from "@/components/ui/BackToTop";
import { createMerchant } from "@/app/(app)/masters/merchants/actions";
import { resolvedHex } from "@/lib/merchantColors";
import { cn } from "@/lib/utils";
import {
  deleteMerchantAccount,
  saveMerchantAccount,
  saveOutletProfile,
} from "./actions";
import {
  buildGoogleMapsUrl,
  calculateDistanceMeters,
  computeOutletAdminSummary,
  DEFAULT_GEOFENCE_RADIUS_M,
  isMerchantAccountFormDirty,
  isWithinGeofence,
  maskBankAccountNumber,
  MAX_GEOFENCE_RADIUS_M,
  MERCHANT_ACCOUNT_STATUS_META,
  MIN_GEOFENCE_RADIUS_M,
  parseCoordinatesFromInput,
  type MerchantAccountFormSnapshot,
  type MerchantAccountStatus,
  type OutletAdminMerchantOption,
  type OutletAdminOption,
  type OutletMerchantAccountView,
  type OutletProfileRow,
} from "./outletAdminUtils";

const OutletGeofenceMap = dynamic(
  () => import("./OutletGeofenceMap").then((m) => m.OutletGeofenceMap),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex h-[320px] sm:h-[380px] w-full items-center justify-center rounded-xl border animate-pulse"
        style={{
          borderColor: "var(--border)",
          backgroundColor: "var(--bg)",
          color: "var(--muted)",
        }}
      >
        <div className="flex items-center gap-2 text-sm">
          <Loader2 size={16} className="animate-spin" />
          Memuat peta OpenStreetMap...
        </div>
      </div>
    ),
  },
);

const RADIUS_PRESETS = [50, 100, 200, 500];
const PASSWORD_AUTO_HIDE_MS = 30000;

async function copyTextToClipboard(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${label} disalin`, "success");
  } catch {
    toast(`Gagal menyalin ${label.toLowerCase()}`, "error");
  }
}

async function fetchAccountPassword(accountId: string): Promise<string | null> {
  const res = await fetch("/api/outlet-admin/reveal-password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ accountId }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    password?: string | null;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(payload.error || "Gagal mengambil password");
  }
  return payload.password ?? null;
}

function QuickAddMerchantModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(() => resolvedHex("Tokopedia Food"));
  const [pending, start] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData();
    fd.set("name", name);
    fd.set("color", color);
    start(async () => {
      const res = await createMerchant(fd);
      if ("error" in res && res.error) {
        toast(res.error, "error");
        return;
      }
      toast(`Merchant "${name.trim()}" ditambahkan`, "success");
      setName("");
      onCreated();
      onClose();
    });
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!pending) onClose();
      }}
      title="Tambah Merchant Dinamis"
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <p className="text-xs" style={{ color: "var(--muted)" }}>
          Merchant baru otomatis terhubung ke Master Food Merchant sehingga
          tersedia juga di Transaksi, Harga Produk, dan Administrasi Outlet.
        </p>
        <div>
          <label htmlFor="quick-merchant-name" className="label">
            Nama Merchant
          </label>
          <input
            id="quick-merchant-name"
            className="input mt-1"
            placeholder="Contoh: Tokopedia Food"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoFocus
          />
        </div>
        <div>
          <label htmlFor="quick-merchant-color" className="label">
            Warna Badge
          </label>
          <div className="mt-1">
            <ColorPicker
              id="quick-merchant-color"
              value={color}
              onChange={setColor}
            />
          </div>
        </div>
        <div>
          <div className="label">Preview</div>
          <div className="mt-1 flex items-center gap-2">
            <MerchantBadge name={name || "Merchant Baru"} color={color} solid />
          </div>
        </div>
        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="btn-outline"
            onClick={onClose}
            disabled={pending}
          >
            Batal
          </button>
          <button type="submit" className="btn-primary" disabled={pending}>
            {pending ? "Menyimpan..." : "Tambah Merchant"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function MerchantAccountModal({
  open,
  onClose,
  outletId,
  outletName,
  merchants,
  editing,
  presetMerchantId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  outletId: string;
  outletName: string;
  merchants: OutletAdminMerchantOption[];
  editing: OutletMerchantAccountView | null;
  presetMerchantId: string;
  onSaved: () => void;
}) {
  const initialSnapshot = useMemo<MerchantAccountFormSnapshot>(
    () => ({
      foodMerchantId:
        editing?.food_merchant_id ?? presetMerchantId ?? merchants[0]?.id ?? "",
      storeName: editing?.merchant_store_name ?? "",
      storeId: editing?.merchant_store_id ?? "",
      email: editing?.account_email ?? "",
      password: "",
      clearPassword: false,
      phone: editing?.registered_phone ?? "",
      ownerName: editing?.owner_name ?? "",
      bankName: editing?.bank_name ?? "",
      bankNumber: editing?.bank_account_number ?? "",
      bankHolder: editing?.bank_account_holder ?? "",
      storeUrl: editing?.store_url ?? "",
      status: editing?.status ?? "active",
      notes: editing?.notes ?? "",
    }),
    [editing, presetMerchantId, merchants],
  );
  const [foodMerchantId, setFoodMerchantId] = useState(
    initialSnapshot.foodMerchantId,
  );
  const [storeName, setStoreName] = useState(initialSnapshot.storeName);
  const [storeId, setStoreId] = useState(initialSnapshot.storeId);
  const [email, setEmail] = useState(initialSnapshot.email);
  const [password, setPassword] = useState(initialSnapshot.password);
  const [showPassword, setShowPassword] = useState(false);
  const [clearPassword, setClearPassword] = useState(
    initialSnapshot.clearPassword,
  );
  const [phone, setPhone] = useState(initialSnapshot.phone);
  const [ownerName, setOwnerName] = useState(initialSnapshot.ownerName);
  const [bankName, setBankName] = useState(initialSnapshot.bankName);
  const [bankNumber, setBankNumber] = useState(initialSnapshot.bankNumber);
  const [bankHolder, setBankHolder] = useState(initialSnapshot.bankHolder);
  const [storeUrl, setStoreUrl] = useState(initialSnapshot.storeUrl);
  const [status, setStatus] = useState<MerchantAccountStatus>(
    initialSnapshot.status,
  );
  const [notes, setNotes] = useState(initialSnapshot.notes);
  const [confirmClose, setConfirmClose] = useState(false);
  const [pending, start] = useTransition();

  const isDirty = isMerchantAccountFormDirty(initialSnapshot, {
    foodMerchantId,
    storeName,
    storeId,
    email,
    password,
    clearPassword,
    phone,
    ownerName,
    bankName,
    bankNumber,
    bankHolder,
    storeUrl,
    status,
    notes,
  });

  function requestClose() {
    if (pending) return;
    if (isDirty) {
      setConfirmClose(true);
      return;
    }
    onClose();
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    start(async () => {
      const res = await saveMerchantAccount({
        id: editing?.id,
        outlet_id: outletId,
        food_merchant_id: foodMerchantId,
        merchant_store_name: storeName,
        merchant_store_id: storeId,
        account_email: email,
        account_password: password,
        clear_password: clearPassword,
        registered_phone: phone,
        owner_name: ownerName,
        bank_name: bankName,
        bank_account_number: bankNumber,
        bank_account_holder: bankHolder,
        store_url: storeUrl,
        status,
        notes,
      });
      if ("error" in res && res.error) {
        toast(res.error, "error");
        return;
      }
      toast(
        editing ? "Akun merchant diperbarui" : "Akun merchant ditambahkan",
        "success",
      );
      onSaved();
      onClose();
    });
  }

  return (
    <>
    <Modal
      open={open}
      onClose={requestClose}
      title={
        editing
          ? `Edit Akun Merchant · ${outletName}`
          : `Tambah Akun Merchant · ${outletName}`
      }
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="acc-merchant" className="label">
              Platform Merchant <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <select
              id="acc-merchant"
              className="input mt-1"
              value={foodMerchantId}
              onChange={(e) => setFoodMerchantId(e.target.value)}
              required
            >
              {merchants.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="acc-status" className="label">
              Status Akun
            </label>
            <select
              id="acc-status"
              className="input mt-1"
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as MerchantAccountStatus)
              }
            >
              <option value="active">Aktif</option>
              <option value="pending">Verifikasi</option>
              <option value="suspended">Ditangguhkan</option>
              <option value="inactive">Nonaktif</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="acc-store-name" className="label">
              Nama Toko di Merchant <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <input
              id="acc-store-name"
              className="input mt-1"
              placeholder="Contoh: Abon Gulung Rajaklana - Jombang"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="acc-store-id" className="label">
              Store / Merchant ID
            </label>
            <input
              id="acc-store-id"
              className="input mt-1"
              placeholder="Opsional"
              value={storeId}
              onChange={(e) => setStoreId(e.target.value)}
            />
          </div>
        </div>

        <div
          className="space-y-3 border-t pt-3.5"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            <Lock size={13} />
            Kredensial Login (Password Terenkripsi AES-256-GCM)
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="acc-email" className="label">
                Email / Username Login
              </label>
              <input
                id="acc-email"
                className="input mt-1"
                placeholder="contoh: gofood.jombang@gmail.com"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="acc-password" className="label">
                Password
              </label>
              <div className="relative mt-1">
                <input
                  id="acc-password"
                  type={showPassword ? "text" : "password"}
                  className="input pr-10"
                  placeholder={
                    editing?.has_password
                      ? "Kosongkan jika tidak diubah"
                      : "Masukkan password akun"
                  }
                  autoComplete="new-password"
                  disabled={clearPassword}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-[var(--hover)] dark:text-slate-400"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                  disabled={clearPassword}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {editing?.has_password && (
                <label className="mt-1.5 inline-flex items-center gap-1.5 text-xs cursor-pointer" style={{ color: "var(--muted)" }}>
                  <input
                    type="checkbox"
                    checked={clearPassword}
                    onChange={(e) => {
                      setClearPassword(e.target.checked);
                      if (e.target.checked) setPassword("");
                    }}
                  />
                  Hapus password tersimpan
                </label>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="acc-phone" className="label">
                No. HP Terdaftar / OTP
              </label>
              <input
                id="acc-phone"
                className="input mt-1"
                placeholder="Contoh: 0812xxxxxxxx"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="acc-owner" className="label">
                Nama Pemilik / PIC Merchant
              </label>
              <input
                id="acc-owner"
                className="input mt-1"
                placeholder="Nama terdaftar di platform"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div
          className="space-y-3 border-t pt-3.5"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--muted)" }}>
            <Landmark size={13} />
            Rekening Pencairan Dana
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="acc-bank-name" className="label">
                Nama Bank
              </label>
              <input
                id="acc-bank-name"
                className="input mt-1"
                placeholder="Contoh: BCA / Mandiri"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="acc-bank-number" className="label">
                No. Rekening
              </label>
              <input
                id="acc-bank-number"
                className="input mt-1 tabular-nums"
                inputMode="numeric"
                placeholder="Contoh: 1234567890"
                value={bankNumber}
                onChange={(e) => setBankNumber(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="acc-bank-holder" className="label">
                Atas Nama Rekening
              </label>
              <input
                id="acc-bank-holder"
                className="input mt-1"
                placeholder="Nama pemilik rekening"
                value={bankHolder}
                onChange={(e) => setBankHolder(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="acc-store-url" className="label">
              Link Toko Online
            </label>
            <input
              id="acc-store-url"
              className="input mt-1"
              placeholder="https://gofood.co.id/..."
              value={storeUrl}
              onChange={(e) => setStoreUrl(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="acc-notes" className="label">
              Catatan
            </label>
            <input
              id="acc-notes"
              className="input mt-1"
              placeholder="Info tambahan (jadwal cair, email pemulihan, dll.)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            className="btn-outline"
            onClick={requestClose}
            disabled={pending}
          >
            Batal
          </button>
          <button
            type="submit"
            className="btn-primary"
            disabled={pending || !foodMerchantId}
          >
            {pending ? "Menyimpan..." : editing ? "Simpan Perubahan" : "Simpan Akun"}
          </button>
        </div>
      </form>
    </Modal>

    <ConfirmDialog
      open={confirmClose}
      onClose={() => setConfirmClose(false)}
      onConfirm={() => {
        setConfirmClose(false);
        onClose();
      }}
      title="Buang perubahan akun merchant?"
      message="Isian yang belum disimpan akan hilang jika jendela ditutup."
      confirmText="Buang Perubahan"
      cancelText="Lanjut Mengisi"
      danger={true}
    />
    </>
  );
}

function MerchantAccountCard({
  account,
  merchant,
  onEdit,
  onDelete,
}: {
  account: OutletMerchantAccountView;
  merchant: OutletAdminMerchantOption | undefined;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);
  const [loadingPassword, setLoadingPassword] = useState(false);
  const [showBankNumber, setShowBankNumber] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  function hidePassword() {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setRevealedPassword(null);
  }

  async function handleTogglePassword() {
    if (revealedPassword !== null) {
      hidePassword();
      return;
    }
    setLoadingPassword(true);
    try {
      const secret = await fetchAccountPassword(account.id);
      if (secret === null) {
        toast("Password belum tersimpan untuk akun ini", "info");
        return;
      }
      setRevealedPassword(secret);
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      hideTimerRef.current = window.setTimeout(() => {
        setRevealedPassword(null);
        hideTimerRef.current = null;
      }, PASSWORD_AUTO_HIDE_MS);
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Gagal membuka password",
        "error",
      );
    } finally {
      setLoadingPassword(false);
    }
  }

  async function handleCopyPassword() {
    if (revealedPassword !== null) {
      await copyTextToClipboard(revealedPassword, "Password");
      return;
    }
    setLoadingPassword(true);
    try {
      const secret = await fetchAccountPassword(account.id);
      if (secret === null) {
        toast("Password belum tersimpan", "info");
        return;
      }
      await copyTextToClipboard(secret, "Password");
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Gagal menyalin password",
        "error",
      );
    } finally {
      setLoadingPassword(false);
    }
  }

  const statusMeta = MERCHANT_ACCOUNT_STATUS_META[account.status];

  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <MerchantBadge
              name={merchant?.name ?? "Merchant"}
              color={merchant?.color ?? null}
              solid
            />
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
                statusMeta.badgeClass,
              )}
            >
              {statusMeta.label}
            </span>
          </div>
          <div className="font-semibold leading-snug">
            {account.merchant_store_name}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: "var(--muted)" }}>
            {account.merchant_store_id && (
              <span className="tabular-nums">ID: {account.merchant_store_id}</span>
            )}
            {account.store_url && (
              <a
                href={account.store_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-brand hover:underline dark:text-red-400"
              >
                Buka Toko <ExternalLink size={12} />
              </a>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            className="btn-ghost h-9 w-9 p-0 sm:h-8 sm:w-8"
            onClick={onEdit}
            title="Edit akun merchant"
            aria-label={`Edit akun ${account.merchant_store_name}`}
          >
            <Pencil size={15} />
          </button>
          <button
            type="button"
            className="btn-ghost h-9 w-9 p-0 text-red-600 dark:text-red-400 sm:h-8 sm:w-8"
            onClick={onDelete}
            title="Hapus akun merchant"
            aria-label={`Hapus akun ${account.merchant_store_name}`}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="space-y-2 rounded-xl bg-slate-50/90 p-3 text-xs dark:bg-slate-800/45">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Mail size={14} className="shrink-0 text-slate-500 dark:text-slate-400" />
            <span className="truncate font-medium">
              {account.account_email || "Email belum diisi"}
            </span>
          </div>
          {account.account_email && (
            <button
              type="button"
              className="btn-ghost h-7 px-2 text-[11px] shrink-0"
              onClick={() =>
                copyTextToClipboard(account.account_email ?? "", "Email")
              }
            >
              <Copy size={12} /> Salin
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Lock size={14} className="shrink-0 text-slate-500 dark:text-slate-400" />
            {account.has_password ? (
              <code
                className={cn(
                  "truncate rounded px-1.5 py-0.5 text-xs",
                  revealedPassword !== null
                    ? "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
                    : "text-slate-600 dark:text-slate-300",
                )}
              >
                {revealedPassword !== null ? revealedPassword : "••••••••••"}
              </code>
            ) : (
              <span style={{ color: "var(--muted)" }}>Password belum diisi</span>
            )}
          </div>
          {account.has_password && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                className="btn-ghost h-7 px-2 text-[11px]"
                onClick={handleTogglePassword}
                disabled={loadingPassword}
              >
                {loadingPassword ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : revealedPassword !== null ? (
                  <EyeOff size={12} />
                ) : (
                  <Eye size={12} />
                )}
                {revealedPassword !== null ? "Tutup" : "Lihat"}
              </button>
              <button
                type="button"
                className="btn-ghost h-7 px-2 text-[11px]"
                onClick={handleCopyPassword}
                disabled={loadingPassword}
              >
                <Copy size={12} /> Salin
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Phone size={14} className="shrink-0 text-slate-500 dark:text-slate-400" />
            <span className="truncate tabular-nums">
              {account.registered_phone || "No. HP belum diisi"}
            </span>
          </div>
          {account.registered_phone && (
            <button
              type="button"
              className="btn-ghost h-7 px-2 text-[11px] shrink-0"
              onClick={() =>
                copyTextToClipboard(account.registered_phone ?? "", "No. HP")
              }
            >
              <Copy size={12} /> Salin
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <UserRound size={14} className="shrink-0 text-slate-500 dark:text-slate-400" />
          <span className="truncate">
            Pemilik/PIC:{" "}
            <strong className="font-semibold">
              {account.owner_name || "-"}
            </strong>
          </span>
        </div>
      </div>

      <div className="space-y-1.5 rounded-xl bg-slate-50/90 p-3 text-xs dark:bg-slate-800/45">
        <div className="flex items-center gap-1.5 font-semibold" style={{ color: "var(--muted)" }}>
          <Landmark size={13} />
          Rekening Pencairan Dana
        </div>
        {account.bank_name ||
        account.bank_account_number ||
        account.bank_account_holder ? (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {account.bank_name || "Bank -"} ·{" "}
                {account.bank_account_holder || "A/n -"}
              </span>
            </div>
            {account.bank_account_number && (
              <div className="flex items-center justify-between gap-2">
                <code className="tabular-nums font-medium">
                  {showBankNumber
                    ? account.bank_account_number
                    : maskBankAccountNumber(account.bank_account_number)}
                </code>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    className="btn-ghost h-7 px-2 text-[11px]"
                    onClick={() => setShowBankNumber((v) => !v)}
                  >
                    {showBankNumber ? <EyeOff size={12} /> : <Eye size={12} />}
                    {showBankNumber ? "Tutup" : "Lihat"}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost h-7 px-2 text-[11px]"
                    onClick={() =>
                      copyTextToClipboard(
                        account.bank_account_number ?? "",
                        "No. rekening",
                      )
                    }
                  >
                    <Copy size={12} /> Salin
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div style={{ color: "var(--muted)" }}>Belum diisi</div>
        )}
      </div>

      {account.notes && (
        <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
          Catatan: {account.notes}
        </p>
      )}
    </div>
  );
}

function OutletLocationTab({
  outlet,
  profile,
  onSaved,
}: {
  outlet: OutletAdminOption;
  profile: OutletProfileRow | null;
  onSaved: () => void;
}) {
  const [address, setAddress] = useState(profile?.address ?? "");
  const [city, setCity] = useState(profile?.city ?? "");
  const [postalCode, setPostalCode] = useState(profile?.postal_code ?? "");
  const [mapsUrl, setMapsUrl] = useState(profile?.google_maps_url ?? "");
  const [latInput, setLatInput] = useState(
    profile?.latitude != null ? String(profile.latitude) : "",
  );
  const [lngInput, setLngInput] = useState(
    profile?.longitude != null ? String(profile.longitude) : "",
  );
  const [radius, setRadius] = useState(
    profile?.geofence_radius_m ?? DEFAULT_GEOFENCE_RADIUS_M,
  );
  const [notes, setNotes] = useState(profile?.notes ?? "");
  const [gpsFix, setGpsFix] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [locating, setLocating] = useState(false);
  const [pending, start] = useTransition();

  const parsedLat = latInput.trim() === "" ? null : Number(latInput);
  const parsedLng = lngInput.trim() === "" ? null : Number(lngInput);
  const hasValidCoords =
    parsedLat !== null &&
    parsedLng !== null &&
    Number.isFinite(parsedLat) &&
    Number.isFinite(parsedLng) &&
    parsedLat >= -90 &&
    parsedLat <= 90 &&
    parsedLng >= -180 &&
    parsedLng <= 180;

  const distanceFromGps =
    gpsFix && hasValidCoords
      ? calculateDistanceMeters(gpsFix.lat, gpsFix.lng, parsedLat, parsedLng)
      : null;
  const gpsInside =
    gpsFix && hasValidCoords
      ? isWithinGeofence(gpsFix.lat, gpsFix.lng, parsedLat, parsedLng, radius)
      : null;

  function handleExtractCoords() {
    const parsed = parseCoordinatesFromInput(mapsUrl);
    if (!parsed) {
      toast(
        "Koordinat tidak ditemukan. Tempel format '-7.54595, 112.23307' atau link Google Maps lengkap.",
        "error",
      );
      return;
    }
    setLatInput(String(parsed.latitude));
    setLngInput(String(parsed.longitude));
    toast("Koordinat berhasil diekstrak ke peta", "success");
  }

  function handleGetGps() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast("Browser ini tidak mendukung fitur GPS", "error");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setGpsFix({ lat, lng });
        setLatInput(String(lat));
        setLngInput(String(lng));
        setLocating(false);
        toast("Lokasi GPS saat ini diterapkan ke pin", "success");
      },
      (err) => {
        setLocating(false);
        toast(
          err.code === err.PERMISSION_DENIED
            ? "Izin lokasi ditolak di browser Anda"
            : "Gagal mengambil lokasi GPS",
          "error",
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    start(async () => {
      const res = await saveOutletProfile({
        outlet_id: outlet.id,
        address,
        city,
        postal_code: postalCode,
        google_maps_url: mapsUrl,
        latitude: latInput.trim() === "" ? null : Number(latInput),
        longitude: lngInput.trim() === "" ? null : Number(lngInput),
        geofence_radius_m: radius,
        notes,
      });
      if ("error" in res && res.error) {
        toast(res.error, "error");
        return;
      }
      toast(`Alamat & geofence ${outlet.name} tersimpan`, "success");
      onSaved();
    });
  }

  return (
    <form onSubmit={handleSave} className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="card p-4 space-y-3 lg:col-span-5">
        <div className="flex items-center gap-2 font-semibold">
          <MapPin size={16} className="text-brand dark:text-red-400" />
          Alamat & Patokan Outlet
        </div>

        <div>
          <label htmlFor="outlet-address" className="label">
            Alamat Lengkap Manual
          </label>
          <textarea
            id="outlet-address"
            className="input mt-1 min-h-[84px]"
            placeholder="Nama jalan, nomor, RT/RW, kelurahan/kecamatan..."
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="outlet-city" className="label">
              Kota / Kabupaten
            </label>
            <input
              id="outlet-city"
              className="input mt-1"
              placeholder="Contoh: Jombang"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="outlet-postal" className="label">
              Kode Pos
            </label>
            <input
              id="outlet-postal"
              className="input mt-1 tabular-nums"
              inputMode="numeric"
              placeholder="Contoh: 61419"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
            />
          </div>
        </div>

        <div>
          <label htmlFor="outlet-gmaps" className="label">
            Link Google Maps / Tempel Koordinat
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="outlet-gmaps"
              className="input flex-1 min-w-0"
              placeholder="https://maps.google.com/... atau -7.5459, 112.2330"
              value={mapsUrl}
              onChange={(e) => setMapsUrl(e.target.value)}
            />
            <button
              type="button"
              className="btn-outline shrink-0 px-3 text-xs"
              onClick={handleExtractCoords}
            >
              Ekstrak
            </button>
          </div>
          <p className="mt-1 text-[11px]" style={{ color: "var(--muted)" }}>
            Tempel link Google Maps lengkap atau koordinat mentah lalu klik
            Ekstrak untuk menaruh pin otomatis di peta.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="outlet-lat" className="label">
              Latitude
            </label>
            <input
              id="outlet-lat"
              type="number"
              step="any"
              className="input mt-1 tabular-nums"
              placeholder="-7.54595"
              value={latInput}
              onChange={(e) => setLatInput(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="outlet-lng" className="label">
              Longitude
            </label>
            <input
              id="outlet-lng"
              type="number"
              step="any"
              className="input mt-1 tabular-nums"
              placeholder="112.23307"
              value={lngInput}
              onChange={(e) => setLngInput(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-2 rounded-xl bg-slate-50/90 p-3 dark:bg-slate-800/45">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="outlet-radius-input" className="label text-xs">
              Radius Geofence
            </label>
            <span className="text-xs font-semibold tabular-nums text-brand dark:text-red-400">
              {radius} meter
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {RADIUS_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={
                  radius === preset
                    ? "btn-primary h-7 px-2.5 text-xs"
                    : "btn-outline h-7 px-2.5 text-xs"
                }
                onClick={() => setRadius(preset)}
              >
                {preset}m
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <input
              type="range"
              aria-label="Slider radius geofence"
              className="flex-1 accent-red-700"
              min={MIN_GEOFENCE_RADIUS_M}
              max={1000}
              step={10}
              value={Math.min(1000, Math.max(MIN_GEOFENCE_RADIUS_M, radius))}
              onChange={(e) => setRadius(Number(e.target.value))}
            />
            <input
              id="outlet-radius-input"
              type="number"
              min={MIN_GEOFENCE_RADIUS_M}
              max={MAX_GEOFENCE_RADIUS_M}
              className="input w-24 h-9 text-right tabular-nums"
              value={radius}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) {
                  setRadius(
                    Math.max(
                      MIN_GEOFENCE_RADIUS_M,
                      Math.min(MAX_GEOFENCE_RADIUS_M, Math.round(n)),
                    ),
                  );
                }
              }}
            />
          </div>
        </div>

        <div>
          <label htmlFor="outlet-notes" className="label">
            Catatan Lokasi / Patokan
          </label>
          <input
            id="outlet-notes"
            className="input mt-1"
            placeholder="Contoh: Sebelah Alfamart, parkir motor tersedia"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <button
          type="submit"
          className="btn-primary w-full h-10"
          disabled={pending}
        >
          {pending ? "Menyimpan..." : "Simpan Alamat & Geofence"}
        </button>
      </div>

      <div className="card p-4 space-y-3 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-semibold">Peta Geofence Interaktif</div>
            <div className="text-xs" style={{ color: "var(--muted)" }}>
              Klik peta atau geser pin merah untuk menentukan titik outlet.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-outline h-9 px-3 text-xs inline-flex items-center gap-1.5"
              onClick={handleGetGps}
              disabled={locating}
            >
              {locating ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Crosshair size={14} />
              )}
              Ambil GPS Saat Ini
            </button>
            {hasValidCoords && (
              <>
                <a
                  href={buildGoogleMapsUrl(parsedLat, parsedLng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-outline h-9 px-3 text-xs inline-flex items-center gap-1.5"
                >
                  Google Maps <ExternalLink size={13} />
                </a>
                <button
                  type="button"
                  className="btn-ghost h-9 px-2.5 text-xs text-red-600 dark:text-red-400"
                  onClick={() => {
                    setLatInput("");
                    setLngInput("");
                    setGpsFix(null);
                  }}
                >
                  Hapus Pin
                </button>
              </>
            )}
          </div>
        </div>

        <OutletGeofenceMap
          latitude={hasValidCoords ? parsedLat : null}
          longitude={hasValidCoords ? parsedLng : null}
          radiusMeters={radius}
          outletName={outlet.name}
          onSelectCoordinates={(lat, lng) => {
            setLatInput(String(lat));
            setLngInput(String(lng));
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div style={{ color: "var(--muted)" }}>
            {hasValidCoords ? (
              <span>
                Titik pin:{" "}
                <strong className="tabular-nums text-[color:var(--fg)]">
                  {parsedLat.toFixed(6)}, {parsedLng.toFixed(6)}
                </strong>{" "}
                · Area radius <strong>{radius}m</strong>
              </span>
            ) : (
              "Belum ada pin titik geofence. Klik peta atau tekan Ambil GPS."
            )}
          </div>
          {distanceFromGps !== null && gpsInside !== null && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold",
                gpsInside
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
              )}
            >
              Jarak GPS ke pin: {distanceFromGps}m (
              {gpsInside ? "Di dalam zona" : "Di luar zona"})
            </span>
          )}
        </div>
      </div>
    </form>
  );
}

export function OutletAdminClient({
  role,
  myOutletId,
  outlets,
  merchants,
  profiles,
  accounts,
  loadError,
}: {
  role: "super_admin" | "kasir";
  myOutletId: string | null;
  outlets: OutletAdminOption[];
  merchants: OutletAdminMerchantOption[];
  profiles: OutletProfileRow[];
  accounts: OutletMerchantAccountView[];
  loadError: string | null;
}) {
  const router = useRouter();
  const isAdmin = role === "super_admin";

  const [selectedOutletId, setSelectedOutletId] = useState(
    () => (isAdmin ? outlets[0]?.id : myOutletId) ?? outlets[0]?.id ?? "",
  );
  const [activeTab, setActiveTab] = useState<"accounts" | "location">(
    "accounts",
  );
  const [search, setSearch] = useState("");
  const [merchantFilter, setMerchantFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalKey, setAccountModalKey] = useState(0);
  const [editingAccount, setEditingAccount] =
    useState<OutletMerchantAccountView | null>(null);
  const [presetMerchantId, setPresetMerchantId] = useState("");
  const [deletingAccount, setDeletingAccount] =
    useState<OutletMerchantAccountView | null>(null);
  const [deletingPending, startDelete] = useTransition();
  const [quickMerchantOpen, setQuickMerchantOpen] = useState(false);

  const activeOutlet = useMemo(
    () =>
      outlets.find((o) => o.id === selectedOutletId) ?? outlets[0] ?? null,
    [outlets, selectedOutletId],
  );

  const profileMap = useMemo(() => {
    const map = new Map<string, OutletProfileRow>();
    for (const p of profiles) {
      map.set(p.outlet_id, p);
    }
    return map;
  }, [profiles]);

  const merchantMap = useMemo(() => {
    const map = new Map<string, OutletAdminMerchantOption>();
    for (const m of merchants) {
      map.set(m.id, m);
    }
    return map;
  }, [merchants]);

  const activeProfile = activeOutlet
    ? (profileMap.get(activeOutlet.id) ?? null)
    : null;

  const outletAccounts = useMemo(() => {
    if (!activeOutlet) return [];
    return accounts.filter((a) => a.outlet_id === activeOutlet.id);
  }, [accounts, activeOutlet]);

  const activeSummary = useMemo(
    () => computeOutletAdminSummary(activeProfile, outletAccounts, merchants),
    [activeProfile, outletAccounts, merchants],
  );

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return outletAccounts.filter((acc) => {
      if (merchantFilter && acc.food_merchant_id !== merchantFilter) {
        return false;
      }
      if (statusFilter && acc.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const merchantName =
        merchantMap.get(acc.food_merchant_id)?.name.toLowerCase() ?? "";
      return [
        merchantName,
        acc.merchant_store_name,
        acc.merchant_store_id ?? "",
        acc.account_email ?? "",
        acc.owner_name ?? "",
        acc.bank_name ?? "",
        acc.bank_account_holder ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [merchantFilter, merchantMap, outletAccounts, search, statusFilter]);

  function openAddAccount(merchantId = "") {
    setEditingAccount(null);
    setPresetMerchantId(merchantId || merchants[0]?.id || "");
    setAccountModalKey((k) => k + 1);
    setAccountModalOpen(true);
  }

  function openEditAccount(acc: OutletMerchantAccountView) {
    setEditingAccount(acc);
    setPresetMerchantId(acc.food_merchant_id);
    setAccountModalKey((k) => k + 1);
    setAccountModalOpen(true);
  }

  function handleConfirmDelete() {
    if (!deletingAccount) return;
    startDelete(async () => {
      const res = await deleteMerchantAccount(deletingAccount.id);
      setDeletingAccount(null);
      if ("error" in res && res.error) {
        toast(res.error, "error");
        return;
      }
      toast("Akun merchant dihapus", "success");
      router.refresh();
    });
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold">Administrasi Outlet</h1>
        <ErrorState
          title="Gagal memuat data administrasi outlet"
          message={loadError}
          onRetry={() => router.refresh()}
        />
      </div>
    );
  }

  if (!activeOutlet) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold">Administrasi Outlet</h1>
        <div className="card p-6">
          <EmptyState
            icon={Building2}
            title="Outlet belum tersedia"
            description={
              isAdmin
                ? "Tambahkan outlet terlebih dahulu di menu Master Outlet."
                : "Akun kasir Anda belum dikaitkan dengan outlet mana pun. Hubungi Super Admin."
            }
          />
        </div>
      </div>
    );
  }

  const coveredSet = new Set(activeSummary.coveredMerchantIds);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Administrasi Outlet</h1>
          <p className="mt-0.5 text-xs sm:text-sm" style={{ color: "var(--muted)" }}>
            Akun merchant terenkripsi, rekening pencairan, alamat, dan zona geofence outlet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <>
              <button
                type="button"
                className="btn-outline h-9 px-3 text-xs sm:text-sm inline-flex items-center gap-1.5"
                onClick={() => setQuickMerchantOpen(true)}
              >
                <Plus size={15} />
                <span>Tambah Merchant</span>
              </button>
              <Link
                href="/masters/merchants"
                className="btn-ghost h-9 px-3 text-xs sm:text-sm"
              >
                Master Merchant
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Super Admin Outlet Readiness Selector */}
      {isAdmin ? (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {outlets.map((outlet) => {
            const p = profileMap.get(outlet.id) ?? null;
            const accs = accounts.filter((a) => a.outlet_id === outlet.id);
            const sum = computeOutletAdminSummary(p, accs, merchants);
            const selected = outlet.id === activeOutlet.id;
            return (
              <button
                key={outlet.id}
                type="button"
                onClick={() => setSelectedOutletId(outlet.id)}
                className={cn(
                  "card p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                  selected
                    ? "border-brand bg-red-50/40 dark:bg-red-950/20"
                    : "hover:bg-[var(--hover)]/50",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm truncate">
                    {outlet.name}
                  </span>
                  {selected && (
                    <span className="shrink-0 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-white">
                      Dipilih
                    </span>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]" style={{ color: "var(--muted)" }}>
                  <span className="tabular-nums font-medium">
                    Akun {sum.coveredMerchantIds.length}/{merchants.length}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        sum.hasAddress ? "bg-emerald-500" : "bg-amber-500",
                      )}
                      aria-hidden="true"
                    />
                    Alamat
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span
                      className={cn(
                        "h-1.5 w-1.5 rounded-full",
                        sum.hasGeofence
                          ? "bg-emerald-500"
                          : "bg-slate-300 dark:bg-slate-600",
                      )}
                      aria-hidden="true"
                    />
                    Pin
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="card flex flex-wrap items-center justify-between gap-2 p-3">
          <div className="flex items-center gap-2">
            <Store size={18} className="text-brand dark:text-red-400" />
            <div>
              <div className="text-sm font-bold">{activeOutlet.name}</div>
              <div className="text-xs" style={{ color: "var(--muted)" }}>
                Outlet Anda · {activeSummary.coveredMerchantIds.length}/
                {merchants.length} merchant terdata
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" style={{ color: "var(--muted)" }}>
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  activeSummary.hasAddress ? "bg-emerald-500" : "bg-amber-500",
                )}
                aria-hidden="true"
              />
              {activeSummary.hasAddress ? "Alamat Lengkap" : "Alamat Belum Diisi"}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  activeSummary.hasGeofence
                    ? "bg-emerald-500"
                    : "bg-slate-300 dark:bg-slate-600",
                )}
                aria-hidden="true"
              />
              {activeSummary.hasGeofence
                ? `Geofence ${activeProfile?.geofence_radius_m ?? DEFAULT_GEOFENCE_RADIUS_M}m`
                : "Pin Belum Diatur"}
            </span>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div
        className="inline-flex flex-wrap gap-0.5 rounded-xl border p-1"
        style={{
          borderColor: "var(--border)",
          backgroundColor: "var(--card)",
        }}
        role="tablist"
        aria-label="Tab Administrasi Outlet"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "accounts"}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition",
            activeTab === "accounts"
              ? "bg-brand text-white"
              : "hover:bg-[var(--hover)] text-[color:var(--muted)]",
          )}
          onClick={() => setActiveTab("accounts")}
        >
          <Store size={15} />
          Akun Merchant ({outletAccounts.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "location"}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-semibold transition",
            activeTab === "location"
              ? "bg-brand text-white"
              : "hover:bg-[var(--hover)] text-[color:var(--muted)]",
          )}
          onClick={() => setActiveTab("location")}
        >
          <MapPin size={15} />
          Alamat &amp; Geofence
        </button>
      </div>

      {activeTab === "accounts" ? (
        <div className="space-y-4">
          {/* Dynamic Merchant Checklist */}
          <div className="card p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-semibold">
                  Kelengkapan Akun · {activeOutlet.name}
                </div>
                <div className="text-xs" style={{ color: "var(--muted)" }}>
                  Daftar mengikuti Master Food Merchant. Klik platform yang
                  belum terdaftar untuk langsung menambahkan akun.
                </div>
              </div>
              <button
                type="button"
                className="btn-primary h-9 px-3 text-xs sm:text-sm inline-flex items-center gap-1.5"
                onClick={() => openAddAccount()}
                disabled={merchants.length === 0}
              >
                <Plus size={15} />
                <span>Tambah Akun</span>
              </button>
            </div>

            {merchants.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {merchants.map((merchant) => {
                  const isCovered = coveredSet.has(merchant.id);
                  return (
                    <button
                      key={merchant.id}
                      type="button"
                      onClick={() =>
                        isCovered
                          ? setMerchantFilter((cur) =>
                              cur === merchant.id ? "" : merchant.id,
                            )
                          : openAddAccount(merchant.id)
                      }
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
                        isCovered
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                          : "border-dashed border-slate-300 hover:border-brand hover:bg-red-50/40 dark:border-slate-700 dark:hover:bg-red-950/20",
                      )}
                    >
                      {isCovered ? (
                        <CheckCircle2 size={13} />
                      ) : (
                        <Plus size={13} />
                      )}
                      <span>{merchant.name}</span>
                      {!isCovered && (
                        <span className="text-[10px]" style={{ color: "var(--muted)" }}>
                          (Tambah)
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Belum ada merchant di Master Food Merchant.
              </p>
            )}
          </div>

          {/* Filter & Search Toolbar */}
          {outletAccounts.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400"
                />
                <input
                  type="search"
                  className="input pl-9 pr-9"
                  placeholder="Cari nama toko, email, pemilik, atau bank..."
                  aria-label="Cari akun merchant"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-[var(--hover)] dark:text-slate-400"
                    aria-label="Hapus pencarian"
                    onClick={() => setSearch("")}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <select
                className="input w-auto min-w-[140px]"
                aria-label="Filter merchant"
                value={merchantFilter}
                onChange={(e) => setMerchantFilter(e.target.value)}
              >
                <option value="">Semua Merchant</option>
                {merchants.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>

              <select
                className="input w-auto min-w-[130px]"
                aria-label="Filter status akun"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">Semua Status</option>
                <option value="active">Aktif</option>
                <option value="pending">Verifikasi</option>
                <option value="suspended">Ditangguhkan</option>
                <option value="inactive">Nonaktif</option>
              </select>
            </div>
          )}

          {/* Account Cards */}
          {filteredAccounts.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredAccounts.map((acc) => (
                <MerchantAccountCard
                  key={acc.id}
                  account={acc}
                  merchant={merchantMap.get(acc.food_merchant_id)}
                  onEdit={() => openEditAccount(acc)}
                  onDelete={() => setDeletingAccount(acc)}
                />
              ))}
            </div>
          ) : (
            <div className="card p-6">
              <EmptyState
                icon={Store}
                title={
                  outletAccounts.length === 0
                    ? `Belum ada akun merchant untuk ${activeOutlet.name}`
                    : "Tidak ada akun yang cocok dengan filter"
                }
                description={
                  outletAccounts.length === 0
                    ? "Catat email, password terenkripsi, pemilik merchant, dan rekening pencairan agar rapi & aman."
                    : "Ubah kata kunci pencarian atau reset filter."
                }
                action={
                  outletAccounts.length === 0 ? (
                    <button
                      type="button"
                      className="btn-primary inline-flex items-center gap-1.5"
                      onClick={() => openAddAccount()}
                      disabled={merchants.length === 0}
                    >
                      <Plus size={15} />
                      Tambah Akun Pertama
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={() => {
                        setSearch("");
                        setMerchantFilter("");
                        setStatusFilter("");
                      }}
                    >
                      Reset Filter
                    </button>
                  )
                }
              />
            </div>
          )}
        </div>
      ) : (
        <OutletLocationTab
          key={`${activeOutlet.id}-${activeProfile?.updated_at ?? "empty"}`}
          outlet={activeOutlet}
          profile={activeProfile}
          onSaved={() => router.refresh()}
        />
      )}

      {/* Subtle Check legend for accessibility */}
      {isAdmin && activeSummary.missingMerchants.length === 0 && merchants.length > 0 && (
        <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
          <Check size={14} />
          Semua merchant di Master Food Merchant sudah terdata untuk {activeOutlet.name}.
        </div>
      )}

      <MerchantAccountModal
        key={`${accountModalKey}-${editingAccount?.id ?? presetMerchantId}`}
        open={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        outletId={activeOutlet.id}
        outletName={activeOutlet.name}
        merchants={merchants}
        editing={editingAccount}
        presetMerchantId={presetMerchantId}
        onSaved={() => router.refresh()}
      />

      {isAdmin && (
        <QuickAddMerchantModal
          open={quickMerchantOpen}
          onClose={() => setQuickMerchantOpen(false)}
          onCreated={() => router.refresh()}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingAccount)}
        onClose={() => {
          if (!deletingPending) setDeletingAccount(null);
        }}
        onConfirm={handleConfirmDelete}
        title="Hapus Akun Merchant"
        message={
          <>
            Data akun <b>&quot;{deletingAccount?.merchant_store_name}&quot;</b>{" "}
            beserta kredensial tersimpan akan dihapus permanen.
          </>
        }
        busy={deletingPending}
      />
      <BackToTop />
    </div>
  );
}
