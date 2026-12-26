"use client";
import { createClient } from "@/lib/supabase/client";
import { useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { clearRouteMemory } from "@/lib/routeMemory";

export function LogoutButton() {
  const [loading, setLoading] = useState(false);
  async function logout() {
    setLoading(true);
    clearRouteMemory();
    const supabase = createClient();
    await supabase.auth.signOut();
    // Full reload supaya semua Router Cache + Server Component cache hilang
    window.location.replace("/login");
  }
  return (
    <button
      type="button"
      onClick={logout}
      disabled={loading}
      className="btn-outline h-9 w-9 p-0 sm:h-auto sm:w-auto sm:px-3 sm:py-2 shrink-0"
      aria-label="Keluar dari akun"
      title="Keluar"
    >
      {loading ? (
        <Loader2 size={15} className="animate-spin" aria-hidden="true" />
      ) : (
        <LogOut size={15} aria-hidden="true" />
      )}
      <span className="hidden sm:inline">{loading ? "Keluar..." : "Keluar"}</span>
    </button>
  );
}
