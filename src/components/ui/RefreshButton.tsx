"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export function RefreshButton({
  className,
  label,
  onRefresh,
}: {
  className?: string;
  label?: string;
  onRefresh?: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <button
      type="button"
      className={cn(
        "btn-outline h-9 w-9 shrink-0 p-0 sm:w-auto sm:px-3 text-xs sm:text-sm",
        className,
      )}
      disabled={isPending}
      aria-label={isPending ? "Menyegarkan data" : "Segarkan data"}
      title="Segarkan data"
      onClick={() => {
        startTransition(() => {
          onRefresh?.();
          router.refresh();
        });
      }}
    >
      <RefreshCw
        size={15}
        className={cn(isPending && "motion-safe:animate-spin")}
        aria-hidden="true"
      />
      <span className="hidden sm:inline">
        {isPending ? "Menyegarkan..." : (label ?? "Segarkan")}
      </span>
    </button>
  );
}
