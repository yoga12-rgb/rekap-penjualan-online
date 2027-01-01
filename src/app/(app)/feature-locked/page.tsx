import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { isCentralKitchenProfile, requireProfile } from "@/lib/auth";
import { isInventoryEnabledForProfile } from "@/lib/inventoryAccess";

export const dynamic = "force-dynamic";

export default async function FeatureLockedPage() {
  const profile = await requireProfile();
  const isPro = isCentralKitchenProfile(profile);
  const inventoryEnabled = await isInventoryEnabledForProfile(profile);

  if (inventoryEnabled) {
    redirect(isPro ? "/inventory" : "/dashboard");
  }
  if (!isPro) {
    redirect("/dashboard");
  }

  return (
    <div className="mx-auto max-w-lg py-10 sm:py-16">
      <section className="card rounded-2xl p-6 sm:p-8 text-center space-y-4">
        <div
          className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
          aria-hidden="true"
        >
          <Lock size={22} />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Fitur Belum Diaktifkan
          </h1>
          <p className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
            Modul Inventaris &amp; Produksi untuk akun Central Kitchen (PRO)
            sedang ditutup sementara sambil menunggu persiapan data awal oleh
            Super Admin.
          </p>
        </div>
        <div className="rounded-xl bg-slate-50/90 px-4 py-3 text-xs leading-relaxed dark:bg-slate-800/45" style={{ color: "var(--muted)" }}>
          Silakan hubungi Super Admin jika Anda memerlukan akses atau setelah
          fitur siap digunakan.
        </div>
      </section>
    </div>
  );
}
