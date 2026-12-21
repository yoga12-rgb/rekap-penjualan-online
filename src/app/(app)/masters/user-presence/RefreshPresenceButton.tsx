"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

export function RefreshPresenceButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button
      type="button"
      onClick={() => startTransition(() => router.refresh())}
      disabled={pending}
      className="btn-outline shrink-0 gap-1.5 text-xs sm:text-sm"
      aria-label="Muat ulang status user online"
    >
      <RefreshCw
        size={15}
        className={pending ? "animate-spin" : undefined}
        aria-hidden
      />
      <span>{pending ? "Memuat..." : "Refresh"}</span>
    </button>
  );
}
