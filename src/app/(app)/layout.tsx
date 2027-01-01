import { isCentralKitchenProfile, requireProfile } from "@/lib/auth";
import { isInventoryEnabledForProfile } from "@/lib/inventoryAccess";
import { getCachedPendingStatementsCount } from "@/lib/mastersCache";
import { createClient } from "@/lib/supabase/server";
import { InventoryTransferInboxProvider } from "@/components/InventoryTransferInbox";
import { ToastHost } from "@/components/Toast";
import { LogoutButton } from "@/components/LogoutButton";
import { Sidebar } from "@/components/Sidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NavProgress } from "@/components/NavProgress";
import { PageTransition } from "@/components/PageTransition";
import { RouteMemoryTracker } from "@/components/RouteMemoryTracker";
import { PresenceHeartbeat } from "@/components/PresenceHeartbeat";
import { MobileNavbar } from "@/components/MobileNavbar";
import { Suspense } from "react";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function getPendingTransfersCount(
  isAdmin: boolean,
  outletId: string | null,
): Promise<number> {
  if (!isAdmin && !outletId) return 0;
  try {
    const supabase = await createClient();
    let query = supabase
      .from("inv_transfers")
      .select("id", { count: "exact", head: true })
      .in("status", ["pending", "in_transit"]);
    if (!isAdmin && outletId) {
      query = query.eq("to_location_id", outletId);
    }
    const { count, error } = await query;
    if (error) return 0;
    return count ?? 0;
  } catch {
    return 0;
  }
}

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireProfile();
  const isAdmin = profile.role === "super_admin";
  const isCentralKitchen = isCentralKitchenProfile(profile);
  const inventoryEnabled = await isInventoryEnabledForProfile(profile);
  const hideNav = isCentralKitchen && !inventoryEnabled;
  const roleLabel = isAdmin
    ? "Super Admin"
    : isCentralKitchen
      ? "Produksi"
      : "Kasir";
  const [pendingStatementsCount, pendingTransfersCount] = await Promise.all([
    isAdmin ? getCachedPendingStatementsCount() : Promise.resolve(0),
    inventoryEnabled
      ? getPendingTransfersCount(isAdmin, profile.outlet_id)
      : Promise.resolve(0),
  ]);
  return (
    <InventoryTransferInboxProvider
      initialCount={pendingTransfersCount}
      myOutletId={profile.outlet_id}
      isAdmin={isAdmin}
      enabled={inventoryEnabled}
    >
      <div className="min-h-screen flex">
      <Suspense fallback={null}>
        <NavProgress />
        <RouteMemoryTracker />
      </Suspense>
      <PresenceHeartbeat />
      {!hideNav && (
        <Sidebar
          isAdmin={isAdmin}
          isCentralKitchen={isCentralKitchen}
          inventoryEnabled={inventoryEnabled}
          pendingStatementsCount={pendingStatementsCount}
        />
      )}
      <main className="flex-1 min-w-0 w-full">
        <header
          className="app-header sticky top-0 z-20 flex items-center justify-between gap-2 border-b backdrop-blur-md px-3 sm:px-6 py-3 lg:top-3 lg:mx-6 lg:mt-3 lg:rounded-2xl lg:border lg:px-5"
          style={{
            borderColor: "var(--border)",
            backgroundColor:
              "color-mix(in oklab, var(--card) 85%, transparent)",
          }}
        >
          <div className="min-w-0 flex items-center gap-1.5 sm:gap-2">
            <div className="min-w-0 flex flex-col sm:flex-row sm:items-center sm:gap-2">
              <span className="text-sm font-semibold leading-tight truncate">
                {profile.full_name ?? "User"}
              </span>
              <span
                className="text-[11px] leading-tight sm:hidden"
                style={{ color: "var(--muted)" }}
              >
                {roleLabel}
              </span>
              <span className="badge hidden sm:inline-flex shrink-0">
                {roleLabel}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Suspense fallback={<div className="w-[110px] h-9" aria-hidden />}>
              <ThemeToggle />
            </Suspense>
            <LogoutButton />
          </div>
        </header>
        <div className="p-4 sm:p-6 lg:pt-5 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] lg:pb-6">
          <PageTransition>{children}</PageTransition>
        </div>
      </main>
      {!hideNav && (
        <MobileNavbar
          isAdmin={isAdmin}
          isCentralKitchen={isCentralKitchen}
          inventoryEnabled={inventoryEnabled}
          pendingStatementsCount={pendingStatementsCount}
        />
      )}
      <ToastHost />
      </div>
    </InventoryTransferInboxProvider>
  );
}
