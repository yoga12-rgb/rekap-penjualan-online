"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";

export function BackToTop({
  threshold = 520,
  inline = false,
  bottomOffsetClass,
}: {
  threshold?: number;
  inline?: boolean;
  bottomOffsetClass?: string;
}) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (inline) return;
    function onScroll() {
      setVisible(window.scrollY > threshold);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [inline, threshold]);

  if (!inline && !visible) return null;

  function scrollToTop() {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({
      top: 0,
      behavior: prefersReduced ? "auto" : "smooth",
    });
  }

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label="Kembali ke atas"
      title="Kembali ke atas"
      className={cn(
        "print:hidden inline-flex h-10 w-10 items-center justify-center rounded-full border transition hover:scale-[1.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60",
        !inline &&
          "fixed right-4 z-40",
        !inline &&
          (bottomOffsetClass ??
            "bottom-[calc(6.25rem+env(safe-area-inset-bottom,0px))] lg:bottom-6"),
      )}
      style={{
        backgroundColor: "var(--card)",
        borderColor: "var(--border)",
        color: "var(--fg)",
        boxShadow: "var(--shadow-popover)",
      }}
    >
      <ArrowUp size={17} aria-hidden="true" />
    </button>
  );
}
