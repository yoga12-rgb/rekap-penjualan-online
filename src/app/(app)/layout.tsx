import { requireProfile } from "@/lib/auth";
import { getCachedPendingStatementsCount } from "@/lib/mastersCache";
import { ToastHost } from "@/components/Toast";
import { LogoutButton } from "@/components/LogoutButton";
import { Sidebar } from "@/components/Sidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NavProgress } from "@/components/NavProgress";
import { PresenceHeartbeat } from "@/components/PresenceHeartbeat";
import { MobileNavbar } from "@/components/MobileNavbar";
import { Suspense } from "react";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireProfile();
  const isAdmin = profile.role === "super_admin";
  const pendingStatementsCount = isAdmin
    ? await getCachedPendingStatementsCount()
    : 0;
  return (
    <div className="min-h-screen flex">
      <Suspense fallback={null}>
        <NavProgress />
      </Suspense>
      <PresenceHeartbeat />
      <Sidebar
        isAdmin={isAdmin}
        pendingStatementsCount={pendingStatementsCount}
      />
      <main className="flex-1 min-w-0 w-full">
        <header
          className="sticky top-0 z-20 flex items-center justify-between border-b backdrop-blur px-4 sm:px-6 py-3"
          style={{
            borderColor: "var(--border)",
            backgroundColor:
              "color-mix(in oklab, var(--card) 80%, transparent)",
            boxShadow: "var(--shadow-control)",
          }}
        >
          <div className="text-sm min-w-0 flex items-center gap-2">
            <span className="font-medium truncate max-w-[160px] sm:max-w-none">
              {profile.full_name ?? "User"}
            </span>
            <span className="badge shrink-0">
              {profile.role === "super_admin" ? "Super Admin" : "Kasir"}
            </span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <Suspense fallback={<div className="w-[110px] h-9" aria-hidden />}>
              <ThemeToggle />
            </Suspense>
            <LogoutButton />
          </div>
        </header>
        <div className="p-4 sm:p-6 pb-24 md:pb-6">{children}</div>
      </main>
      <MobileNavbar
        isAdmin={isAdmin}
        pendingStatementsCount={pendingStatementsCount}
      />
      <ToastHost />
    </div>
  );
}
